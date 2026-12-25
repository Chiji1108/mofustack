package dev.mofustack.schema

import dev.mofustack.schema.codegen.MofuCodegenApi
import dev.mofustack.schema.codegen.MofuRule
import dev.mofustack.schema.codegen.compareKeys

/** A key that can be left out or hold null, which a nullable type alone cannot tell apart. */
public sealed interface MofuField<out T> {
    public data object Missing : MofuField<Nothing>
    public data class Value<T>(val value: T) : MofuField<T>

    /** The value, or null if the key was left out. */
    public fun orNull(): T? = when (this) {
        Missing -> null
        is Value -> value
    }
}

/**
 * The name and the rules of one field, such as `Event.Fields.title`.
 *
 * Use it to check a single input before the whole model exists.
 */
public class MofuProperty<T> @MofuCodegenApi constructor(
    /** The field name in the schema and in JSON. */
    public val name: String,
    internal val rule: MofuRule<T>,
) {
    /** Check a value of this field. */
    public fun validate(value: T): List<MofuIssue> = buildList { check(value, this) }

    internal fun check(value: T, issues: MutableList<MofuIssue>) {
        val start = issues.size
        rule.check(value, issues)
        issues.nest(start, MofuPathPart.Key(name))
    }

    /** Whether two values mean the same in this field. UUIDs ignore case, and `09:00` is `09:00:00`. */
    public fun sameValue(a: T, b: T): Boolean = rule.same(a, b)

    /** An issue of your own about this field, such as `app.taken`. */
    public fun issue(code: String): MofuIssue = MofuIssue(code, listOf(MofuPathPart.Key(name)))

    /** The issues about this field and anything inside it. */
    public fun issuesIn(issues: List<MofuIssue>): List<MofuIssue> = issues.filter { it.concerns(name) }

    /** The order of valid models by this field. */
    @MofuCodegenApi
    public fun <M> comparator(value: (M) -> T): Comparator<M> =
        Comparator { a, b -> compareKeys(rule.key(value(a)), rule.key(value(b))) }
}

/** A form field that holds text while its model holds a number or an instant. */
public class MofuControl<T> @MofuCodegenApi constructor(private val property: MofuProperty<T>) {
    /** The field name in the schema and in JSON. */
    public val name: String get() = property.name

    /** An issue of your own about this field, such as `app.taken`. */
    public fun issue(code: String): MofuIssue = property.issue(code)

    /** The issues about this field. */
    public fun issuesIn(issues: List<MofuIssue>): List<MofuIssue> = property.issuesIn(issues)

    /** Check the text without keeping the value. */
    public fun validate(text: String): List<MofuIssue> = buildList { read(text, this) }

    /** Read the text as a value of the model. */
    public fun parse(text: String): Result<T> {
        val issues = mutableListOf<MofuIssue>()
        val value = read(text, issues)
        // No issue means that the rule accepted the value. Only then can null be one of its values.
        @Suppress("UNCHECKED_CAST")
        return if (issues.isEmpty()) Result.success(value as T) else failure(issues)
    }

    /** Null if the text broke a rule, or if a blank input stands for null. */
    internal fun read(text: String, issues: MutableList<MofuIssue>): T? {
        val start = issues.size
        val value = property.rule.parse(text).fold({ property.rule.accept(it, issues) }, {
            issues += it.issues
            null
        })
        issues.nest(start, MofuPathPart.Key(name))
        return value
    }
}
