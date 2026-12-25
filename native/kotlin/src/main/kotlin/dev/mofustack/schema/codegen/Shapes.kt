package dev.mofustack.schema.codegen

import dev.mofustack.schema.*
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

/** Runs over the fields of a data class, or over the fields of two at the same time. */
@MofuCodegenApi
public interface MofuVisitor {
    public fun <T> add(property: MofuProperty<T>, value: T, other: T)
}

/** Gathers the issues of one data class or form. */
@MofuCodegenApi
public class MofuCollector internal constructor() : MofuVisitor {
    private val issues = mutableListOf<MofuIssue>()

    /** Broken comparisons come after everything about single fields. */
    private var related = emptyList<MofuIssue>()

    /** Whether an input broke a rule. */
    public val failed: Boolean get() = issues.isNotEmpty()

    override fun <T> add(property: MofuProperty<T>, value: T, other: T): Unit = check(property, value)

    /** Check a field that a form stores as it is. */
    public fun <T> check(property: MofuProperty<T>, value: T): Unit = property.check(value, issues)

    /** Check a field that a form stores as text. The result counts only if nothing has [failed]. */
    public fun <T> read(control: MofuControl<T>, text: String): T? = control.read(text, issues)

    /** Report a broken comparison, unless one of the fields is already wrong by itself. */
    public fun <A, B> compare(left: MofuProperty<A>, a: A?, op: MofuOperator, right: MofuProperty<B>, b: B?) {
        val issue = op.violation(left, a, right, b) ?: return
        if (issues.none { it.concerns(left.name) || it.concerns(right.name) }) related += issue
    }

    internal fun finish(issues: MutableList<MofuIssue>) {
        issues += this.issues
        issues += related
    }
}

internal class Changes : MofuVisitor {
    val names = mutableListOf<String>()

    override fun <T> add(property: MofuProperty<T>, value: T, other: T) {
        if (!property.sameValue(value, other)) names += property.name
    }
}

internal class Writer(tag: Pair<String, String>?) : MofuVisitor {
    val entries = LinkedHashMap<String, JsonElement>()

    init {
        if (tag != null) entries[tag.first] = JsonPrimitive(tag.second)
    }

    override fun <T> add(property: MofuProperty<T>, value: T, other: T) {
        if (!property.rule.isAbsent(value)) entries[property.name] = property.rule.write(value)
    }
}

/** One place in a JSON document. A missing key has no value. Saved data has to be complete, so defaults stay out of it. */
internal class Input(val raw: JsonElement?, val restoring: Boolean) {
    fun inside(raw: JsonElement?) = Input(raw, restoring)

    /** Report a value of the wrong kind. Missing and null have codes of their own. */
    fun mismatch(code: String, issues: MutableList<MofuIssue>): Nothing? {
        issues += MofuIssue(when (raw) {
            null -> "required"
            JsonNull -> "not_nullable"
            else -> code
        })
        return null
    }

    fun text(issues: MutableList<MofuIssue>): String? =
        (raw as? JsonPrimitive)?.takeIf { it.isString }?.content ?: mismatch("type.text", issues)

    fun number(): Double? = (raw as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

    fun fields(issues: MutableList<MofuIssue>): JsonObject? = raw as? JsonObject ?: mismatch("type.object", issues)
}

/** Reads the fields of one data class. */
@MofuCodegenApi
public class MofuReader internal constructor(private val input: Input, private val fields: JsonObject, tag: String?) {
    private val known = HashSet<String>().apply { if (tag != null) add(tag) }
    private val issues = mutableListOf<MofuIssue>()

    /** Broken comparisons come after everything about single fields. */
    private var related = emptyList<MofuIssue>()

    /** Whether a field broke a rule. */
    public val failed: Boolean get() = issues.isNotEmpty()

    /** Read a field. The result counts only if nothing has [failed]. */
    public fun <T> read(property: MofuProperty<T>): T? {
        known += property.name
        val start = issues.size
        val value = property.rule.read(input.inside(fields[property.name]), issues)
        issues.nest(start, MofuPathPart.Key(property.name))
        return if (issues.size == start) value else null
    }

    /** Read a field with a default. Saved data gets no defaults. */
    public fun <T> read(property: MofuProperty<T>, default: T): T? {
        if (input.restoring || property.name in fields) return read(property)
        known += property.name
        return default
    }

    /** Compare fields that were read successfully. */
    public fun <A, B> compare(left: MofuProperty<A>, a: A?, op: MofuOperator, right: MofuProperty<B>, b: B?) {
        op.violation(left, a, right, b)?.let { related += it }
    }

    internal fun finish(issues: MutableList<MofuIssue>) {
        issues += this.issues
        // The order of UTF-16, like the other platforms.
        for (key in fields.keys.filter { it !in known }.sorted()) {
            issues += MofuIssue("unknown_key", listOf(MofuPathPart.Key(key)))
        }
        issues += related
    }
}

internal class ObjectRule<T : Any>(private val type: MofuObjectType<T>) : MofuRule<T>() {
    override val descriptor: SerialDescriptor get() = JsonObject.serializer().descriptor

    override fun check(value: T, issues: MutableList<MofuIssue>) = type.check(value, issues)

    override fun same(a: T, b: T) = type.changedFields(a, b).isEmpty()

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? = type.read(input, null, issues)

    override fun write(value: T): JsonElement = type.write(value)
}

/** One case of a sealed interface. */
@MofuCodegenApi
public abstract class MofuCase<T> internal constructor(internal val name: String) {
    internal abstract fun holds(value: T): Boolean
    internal abstract fun check(value: T, issues: MutableList<MofuIssue>)
    internal abstract fun same(a: T, b: T): Boolean
    internal abstract fun read(input: Input, tag: String, issues: MutableList<MofuIssue>): T?
    internal abstract fun write(value: T, tag: String): JsonObject

    public companion object {
        /** A case without fields. */
        public fun <T> empty(name: String, value: T): MofuCase<T> = EmptyCase(name, value)

        /** A case with a data class. */
        public fun <T, M : Any> model(
            name: String, type: MofuObjectType<M>, wrap: (M) -> T, unwrap: (T) -> M?,
        ): MofuCase<T> = ModelCase(name, type, wrap, unwrap)
    }
}

private class EmptyCase<T>(name: String, private val value: T) : MofuCase<T>(name) {
    override fun holds(value: T) = value == this.value
    override fun check(value: T, issues: MutableList<MofuIssue>) {}
    override fun same(a: T, b: T) = true

    override fun read(input: Input, tag: String, issues: MutableList<MofuIssue>): T? {
        MofuReader(input, input.fields(issues) ?: return null, tag).finish(issues)
        return value
    }

    override fun write(value: T, tag: String) = JsonObject(mapOf(tag to JsonPrimitive(name)))
}

private class ModelCase<T, M : Any>(
    name: String, private val type: MofuObjectType<M>, private val wrap: (M) -> T, private val unwrap: (T) -> M?,
) : MofuCase<T>(name) {
    private fun model(value: T): M = checkNotNull(unwrap(value))

    override fun holds(value: T) = unwrap(value) != null
    override fun check(value: T, issues: MutableList<MofuIssue>) = type.check(model(value), issues)
    override fun same(a: T, b: T) = type.changedFields(model(a), model(b)).isEmpty()
    override fun read(input: Input, tag: String, issues: MutableList<MofuIssue>): T? =
        type.read(input, tag, issues)?.let(wrap)
    override fun write(value: T, tag: String) = type.write(model(value), tag to name)
}

internal class VariantRule<T : Any>(private val type: MofuVariantType<T>) : MofuRule<T>() {
    override val descriptor: SerialDescriptor get() = JsonObject.serializer().descriptor

    private fun case(value: T) = type.table.first { it.holds(value) }

    override fun check(value: T, issues: MutableList<MofuIssue>) = case(value).check(value, issues)

    override fun same(a: T, b: T) = case(a).let { it.holds(b) && it.same(a, b) }

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? {
        val fields = input.fields(issues) ?: return null
        val start = issues.size
        val name = input.inside(fields[type.tag]).text(issues)
        val case = type.table.firstOrNull { it.name == name }
        if (case != null) return case.read(input, type.tag, issues)
        if (name != null) issues += MofuIssue("variant.tag", expected = type.table.joinToString { it.name })
        issues.nest(start, MofuPathPart.Key(type.tag))
        return null
    }

    override fun write(value: T): JsonElement = case(value).write(value, type.tag)
}

/** Takes the changed fields of a saved value into a new patch. */
@MofuCodegenApi
public class MofuChanges internal constructor(private val names: List<String>) {
    private val problems = names.associateWithTo(HashMap()) { "patch.excluded" }

    internal fun finish(): List<MofuIssue> =
        names.mapNotNull { name -> problems[name]?.let { MofuIssue(it, listOf(MofuPathPart.Key(name))) } }

    private fun takes(name: String, unset: Boolean = false): Boolean {
        if (name !in problems) return false
        if (unset) problems[name] = "patch.unset" else problems -= name
        return !unset
    }

    /** A required field. */
    public fun <T> required(name: String, saved: T): T? = if (takes(name)) saved else null

    /** An optional field. The patch cannot tell "leave it" from "remove it". */
    public fun <T> optional(name: String, saved: T?): T? = if (takes(name, unset = saved == null)) saved else null

    /** A nullable field. */
    public fun <T> nullable(name: String, saved: T): MofuField<T> =
        if (takes(name)) MofuField.Value(saved) else MofuField.Missing

    /** A field that is optional and nullable. */
    public fun <T> presence(name: String, saved: MofuField<T>): MofuField<T> =
        if (takes(name, unset = saved == MofuField.Missing)) saved else MofuField.Missing
}

/** The changed value of a nullable field, or the saved one. */
@MofuCodegenApi
public fun <T> MofuField<T>.or(saved: T): T = if (this is MofuField.Value) value else saved

/** The changed state of a field that is optional and nullable, or the saved one. */
@MofuCodegenApi
public fun <T> MofuField<T>.orField(saved: MofuField<T>): MofuField<T> = if (this is MofuField.Value) this else saved
