package dev.mofustack.schema

import dev.mofustack.schema.codegen.*
import kotlinx.serialization.json.JsonObject

/** A generated data class, or a generated sealed interface with a data class in each case. */
public interface MofuValidatable<T : MofuValidatable<T>> {
    @MofuCodegenApi
    public val mofuType: MofuModelType<T>

    /** Every rule that this value breaks. */
    public fun validate(): List<MofuIssue> = buildList { mofuType.rule.check(self, this) }

    /** Apply application-only checks after the portable checks pass. Validate again after editing. */
    public fun validated(extra: (T) -> List<MofuIssue> = { emptyList() }): Result<T> {
        val issues = validate().ifEmpty { extra(self) }
        return if (issues.isEmpty()) Result.success(self) else failure(issues)
    }

    /** Whether the values mean the same. UUIDs ignore case, and `09:00` is `09:00:00`. */
    public fun sameValueAs(other: T): Boolean = mofuType.rule.same(self, other)
}

@Suppress("UNCHECKED_CAST")
private val <T : MofuValidatable<T>> MofuValidatable<T>.self: T get() = this as T

/** A generated data class. */
public interface MofuObject<T : MofuObject<T>> : MofuValidatable<T> {
    @MofuCodegenApi
    override val mofuType: MofuObjectType<T>

    /** The names of the fields whose meaning differs. */
    public fun changedFields(other: T): List<String> = mofuType.changedFields(self, other)
}

/** A generated sealed interface. Its JSON is the data class of a case with a tag beside the fields. */
public interface MofuVariant<T : MofuVariant<T>> : MofuValidatable<T>

/** A generated enum. */
public interface MofuEnum {
    /** The spelling in the schema and in JSON. */
    public val wire: String
}

/** A generated type around checked text, such as an ID. */
public interface MofuBrand {
    public val value: String
}

/** Generated changes to a saved [T]. */
public interface MofuPatch<P : MofuPatch<P, T>, T : MofuObject<T>> : MofuObject<P> {
    @MofuCodegenApi
    override val mofuType: MofuPatchType<P, T>

    /** Change a copy of [current] and check the result. */
    public fun applyTo(current: T): Result<T> = mofuType.applyTo(self, current)
}

// The companions of generated types extend these classes. Their parameters keep everything else out.

/** Any generated type. */
public abstract class MofuType<T> internal constructor() {
    internal abstract val rule: MofuRule<T>
}

public abstract class MofuModelType<T> internal constructor() : MofuType<T>() {
    /** Check the whole value once, then write it. */
    @MofuCodegenApi
    public fun toJson(value: T): JsonObject = rule.encode(value) as JsonObject
}

public abstract class MofuObjectType<T : Any> : MofuModelType<T>() {
    final override val rule: MofuRule<T> = ObjectRule(this)

    @MofuCodegenApi
    protected abstract fun visit(value: T, other: T, fields: MofuVisitor)

    @MofuCodegenApi
    protected open fun relate(value: T, fields: MofuCollector) {}

    @MofuCodegenApi
    protected open fun read(fields: MofuReader): T? = ungenerated()

    internal fun check(value: T, issues: MutableList<MofuIssue>) {
        val fields = MofuCollector()
        visit(value, value, fields)
        relate(value, fields)
        fields.finish(issues)
    }

    internal fun changedFields(value: T, other: T): List<String> = Changes().also { visit(value, other, it) }.names

    internal fun write(value: T, tag: Pair<String, String>? = null): JsonObject {
        val writer = Writer(tag)
        visit(value, value, writer)
        return JsonObject(writer.entries)
    }

    /** A [tag] is the key that tells the cases of a sealed interface apart. */
    internal fun read(input: Input, tag: String?, issues: MutableList<MofuIssue>): T? {
        val fields = MofuReader(input, input.fields(issues) ?: return null, tag)
        val value = read(fields)
        fields.finish(issues)
        return value
    }
}

public abstract class MofuVariantType<T : Any>(internal val tag: String) : MofuModelType<T>() {
    final override val rule: MofuRule<T> = VariantRule(this)

    // A case is itself a class that needs this companion while it loads. Wait until both are there.
    internal val table: List<MofuCase<T>> by lazy { cases() }

    @MofuCodegenApi
    protected abstract fun cases(): List<MofuCase<T>>
}

public abstract class MofuEnumType<T>(name: String, values: List<T>) : MofuType<T>() where T : Enum<T>, T : MofuEnum {
    final override val rule: MofuRule<T> = EnumRule(name, values)
}

public abstract class MofuBrandType<T : MofuBrand> @MofuCodegenApi constructor(
    name: String, private val text: MofuTextRule,
) : MofuType<T>() {
    final override val rule: MofuRule<T> = BrandRule(name, text, ::wrap)

    @MofuCodegenApi
    protected abstract fun wrap(value: String): T

    /** Check text without wrapping it. */
    public fun validate(value: String): List<MofuIssue> = listOfNotNull(text.violation(value))

    /** Check text and keep it in the canonical spelling of its format. */
    public fun parse(value: String): Result<T> {
        val issue = text.violation(value) ?: return Result.success(wrap(text.canonical(value)))
        return failure(listOf(issue))
    }
}

public abstract class MofuPatchType<P : MofuPatch<P, T>, T : MofuObject<T>> : MofuObjectType<P>() {
    @MofuCodegenApi
    protected abstract fun merge(patch: P, saved: T): T

    @MofuCodegenApi
    protected abstract fun take(saved: T, fields: MofuChanges): P

    internal fun applyTo(patch: P, current: T): Result<T> = merge(patch, current).validated()

    /** The patch that turns [before] into [after]. Fails if a patch cannot express the difference. */
    public fun diff(before: T, after: T): Result<P> {
        val issues = before.validate().ifEmpty { after.validate() }
        if (issues.isNotEmpty()) return failure(issues)
        val fields = MofuChanges(after.changedFields(before))
        val patch = take(after, fields)
        val problems = fields.finish()
        return if (problems.isEmpty()) Result.success(patch) else failure(problems)
    }
}

internal fun ungenerated(): Nothing = error("Only generated types can extend the Mofu types.")
