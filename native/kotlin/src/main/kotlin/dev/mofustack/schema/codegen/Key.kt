package dev.mofustack.schema.codegen

import dev.mofustack.schema.MofuIssue
import dev.mofustack.schema.MofuPathPart
import dev.mofustack.schema.MofuProperty

/**
 * What equality, ordering and comparisons see of a value: a [Comparable] in a spelling that differs only if
 * the meaning does, or one of these.
 */
internal enum class NoKey {
    /** No such key, or a value that already broke a rule. */
    MISSING,
    NULL,

    /** Lists and models have no order. */
    OPAQUE,
}

private fun rank(key: Any) = when (key) {
    NoKey.MISSING -> 0
    NoKey.NULL -> 1
    else -> 2
}

/** Negative if the first value comes first, and 0 if both mean the same. */
@Suppress("UNCHECKED_CAST")
internal fun compareKeys(a: Any, b: Any): Int = when {
    a is NoKey || b is NoKey -> rank(a).compareTo(rank(b))
    a is String && b is String -> compareText(a, b)
    else -> (a as Comparable<Any>).compareTo(b)
}

// String comparison uses UTF-16 units. Compare code points, so that every platform sorts alike.
private fun compareText(a: String, b: String): Int {
    var i = 0
    while (i < a.length && i < b.length) {
        val x = a.codePointAt(i)
        val y = b.codePointAt(i)
        if (x != y) return x.compareTo(y)
        i += Character.charCount(x)
    }
    return a.length.compareTo(b.length)
}

/** A comparison operator from the schema. */
@MofuCodegenApi
public enum class MofuOperator(private val code: String, private val holds: (Int) -> Boolean) {
    LT("compare.lt", { it < 0 }),
    LTE("compare.lte", { it <= 0 }),
    GT("compare.gt", { it > 0 }),
    GTE("compare.gte", { it >= 0 }),
    EQ("compare.eq", { it == 0 }),
    NE("compare.ne", { it != 0 });

    /** The issue for a broken comparison such as `endsOn >= startsOn`. A field without a value is never compared. */
    internal fun <A, B> violation(left: MofuProperty<A>, a: A?, right: MofuProperty<B>, b: B?): MofuIssue? {
        if (a == null || b == null) return null
        val x = left.rule.key(a)
        val y = right.rule.key(b)
        if (x is NoKey || y is NoKey || holds(compareKeys(x, y))) return null
        return MofuIssue(code, listOf(MofuPathPart.Key(left.name)), other = right.name)
    }
}
