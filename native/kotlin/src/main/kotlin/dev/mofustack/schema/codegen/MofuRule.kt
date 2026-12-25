package dev.mofustack.schema.codegen

import dev.mofustack.schema.MofuField
import dev.mofustack.schema.MofuIssue
import dev.mofustack.schema.MofuPathPart
import dev.mofustack.schema.MofuValidationException
import dev.mofustack.schema.failure
import dev.mofustack.schema.nest
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/**
 * One field of the schema. The same object checks a value, compares it, reads it from JSON and reads it
 * from the text of an input.
 */
@MofuCodegenApi
public abstract class MofuRule<T> internal constructor() {
    /** Report what is wrong. Paths start at this value. */
    internal abstract fun check(value: T, issues: MutableList<MofuIssue>)

    internal open fun key(value: T): Any = NoKey.OPAQUE

    internal open fun same(a: T, b: T): Boolean = compareKeys(key(a), key(b)) == 0

    /** Read the text of an input. Only numbers and instants have one. */
    internal open fun parse(text: String): Result<T> = failure("type.text")

    /** Read a value and check it. The result counts only if nothing was reported, because it can itself be null. */
    internal abstract fun read(input: Input, issues: MutableList<MofuIssue>): T?

    /** Whether JSON leaves the key out. */
    internal open fun isAbsent(value: T) = false

    internal abstract fun write(value: T): JsonElement

    internal open val descriptor: SerialDescriptor get() = JsonElement.serializer().descriptor

    /** Report through [check] and keep the value only if nothing was wrong. */
    internal fun accept(value: T, issues: MutableList<MofuIssue>): T? {
        val start = issues.size
        check(value, issues)
        return if (issues.size == start) value else null
    }

    /** Check a whole value once, then write it. */
    internal fun encode(value: T): JsonElement {
        val issues = buildList { check(value, this) }
        if (issues.isNotEmpty()) throw MofuValidationException(issues)
        return write(value)
    }

    internal fun decode(json: JsonElement, restoring: Boolean): T {
        val issues = mutableListOf<MofuIssue>()
        val value = read(Input(json, restoring), issues)
        if (issues.isNotEmpty()) throw MofuValidationException(issues)
        @Suppress("UNCHECKED_CAST")
        return value as T
    }

    /** A key that can be left out. */
    public fun optional(): MofuRule<T?> = OptionalRule(this, absent = true)

    /** A value that can be null. */
    public fun nullable(): MofuRule<T?> = OptionalRule(this, absent = false)

    /** A key that can be left out or hold null. */
    public fun presence(): MofuRule<MofuField<T>> = PresenceRule(this)

    /** An ordered list. */
    public fun array(min: Long? = null, max: Long? = null): MofuRule<List<T>> = ArrayRule(this, min, max)
}

private class OptionalRule<T>(private val inner: MofuRule<T>, private val absent: Boolean) : MofuRule<T?>() {
    override fun check(value: T?, issues: MutableList<MofuIssue>) {
        if (value != null) inner.check(value, issues)
    }

    override fun key(value: T?): Any = value?.let(inner::key) ?: if (absent) NoKey.MISSING else NoKey.NULL

    override fun same(a: T?, b: T?): Boolean =
        if (a == null || b == null) a == null && b == null else inner.same(a, b)

    override fun parse(text: String): Result<T?> = if (text.isEmpty()) Result.success(null) else inner.parse(text)

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? =
        if (input.raw === (if (absent) null else JsonNull)) null else inner.read(input, issues)

    override fun isAbsent(value: T?) = absent && value == null

    override fun write(value: T?): JsonElement = value?.let(inner::write) ?: JsonNull
}

private class PresenceRule<T>(private val inner: MofuRule<T>) : MofuRule<MofuField<T>>() {
    override fun check(value: MofuField<T>, issues: MutableList<MofuIssue>) {
        if (value is MofuField.Value) inner.check(value.value, issues)
    }

    override fun key(value: MofuField<T>): Any = when (value) {
        MofuField.Missing -> NoKey.MISSING
        is MofuField.Value -> inner.key(value.value)
    }

    override fun same(a: MofuField<T>, b: MofuField<T>): Boolean =
        if (a is MofuField.Value && b is MofuField.Value) inner.same(a.value, b.value) else a == b

    override fun read(input: Input, issues: MutableList<MofuIssue>): MofuField<T>? {
        if (input.raw == null) return MofuField.Missing
        val start = issues.size
        val value = inner.read(input, issues)
        @Suppress("UNCHECKED_CAST")
        return if (issues.size == start) MofuField.Value(value as T) else null
    }

    override fun isAbsent(value: MofuField<T>) = value == MofuField.Missing

    override fun write(value: MofuField<T>): JsonElement = when (value) {
        MofuField.Missing -> JsonNull
        is MofuField.Value -> inner.write(value.value)
    }
}

private class ArrayRule<T>(
    private val items: MofuRule<T>, private val min: Long?, private val max: Long?,
) : MofuRule<List<T>>() {
    private fun size(count: Int, issues: MutableList<MofuIssue>) {
        violation(count, min, max, "array.minItems", "array.maxItems")?.let(issues::add)
    }

    override fun check(value: List<T>, issues: MutableList<MofuIssue>) {
        size(value.size, issues)
        value.forEachIndexed { i, item ->
            val start = issues.size
            items.check(item, issues)
            issues.nest(start, MofuPathPart.Index(i))
        }
    }

    override fun same(a: List<T>, b: List<T>): Boolean {
        if (a.size != b.size) return false
        val others = b.iterator()
        return a.all { items.same(it, others.next()) }
    }

    override fun read(input: Input, issues: MutableList<MofuIssue>): List<T>? {
        val raw = input.raw as? JsonArray ?: return input.mismatch("type.array", issues)
        size(raw.size, issues)
        val result = ArrayList<T>(raw.size)
        raw.forEachIndexed { i, item ->
            val start = issues.size
            val value = items.read(input.inside(item), issues)
            @Suppress("UNCHECKED_CAST")
            if (issues.size == start) result.add(value as T) else issues.nest(start, MofuPathPart.Index(i))
        }
        return result
    }

    override fun write(value: List<T>): JsonElement = JsonArray(value.map(items::write))
}

internal fun violation(n: Int, min: Long?, max: Long?, low: String, high: String): MofuIssue? = when {
    min != null && n < min -> MofuIssue(low, limit = min)
    max != null && n > max -> MofuIssue(high, limit = max)
    else -> null
}
