package dev.mofustack.generated

// @if json
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.*
// @end

// @models

// Shared validation

sealed interface MofuField<out T> {
    data object Missing : MofuField<Nothing>
    data class Value<T>(val value: T) : MofuField<T>

    fun orNull(): T? = when (this) {
        Missing -> null
        is Value -> value
    }
}

sealed interface MofuPathPart {
    data class Key(val name: String) : MofuPathPart
    data class Index(val index: Int) : MofuPathPart
}

enum class MofuLocale { EN, JA }

data class MofuIssue(
    val code: String,
    val path: List<MofuPathPart> = emptyList(),
    val limit: Number? = null,
    val other: String? = null,
    val exactLimit: String? = null,
    val expected: String? = null,
) {
    internal fun at(part: MofuPathPart) = copy(path = listOf(part) + path)

    fun message(locale: MofuLocale = MofuLocale.EN, template: String? = null): String {
        val pattern = template ?: when (code) {
            // @messages
            else -> code
        }
        val amount = exactLimit ?: limit?.let {
            if (it.toDouble() == it.toLong().toDouble()) it.toLong().toString() else it.toString()
        }.orEmpty()
        return pattern.replace("{limit}", amount).replace("{other}", other.orEmpty())
            .replace("{expected}", expected.orEmpty())
    }
}

class MofuValidationException(val issues: List<MofuIssue>) :
// @if json
    SerializationException(
// @else
    IllegalArgumentException(
// @end
        issues.joinToString("\n") { issue ->
            val path = issue.path.joinToString("") {
                when (it) {
                    is MofuPathPart.Key -> ".${it.name}"
                    is MofuPathPart.Index -> "[${it.index}]"
                }
            }
            "$$path [${issue.code}] ${issue.message()}"
        }
    )

// @if conversions
private fun <T> mofuFailure(code: String, limit: Int? = null): Result<T> =
    Result.failure(MofuValidationException(listOf(MofuIssue(code, limit = limit))))

// @end
private fun <T> mofuValidated(value: T, standard: List<MofuIssue>, extra: (T) -> List<MofuIssue>): Result<T> {
    val issues = standard.ifEmpty { extra(value) }
    return if (issues.isEmpty()) Result.success(value) else Result.failure(MofuValidationException(issues))
}

class MofuProperty<T> internal constructor(
    val name: String, internal val rule: MofuRule<T>, private val same: (T, T) -> Boolean = { a, b -> a == b },
) {
    fun sameValue(a: T, b: T): Boolean = same(a, b)

    fun validate(value: T): List<MofuIssue> {
        val errors = rule.check(value)
        if (errors.isEmpty()) return emptyList()
        return errors.map { it.at(MofuPathPart.Key(name)) }
    }

    // @if comparisons
    internal fun checked(value: T, issues: MutableList<MofuIssue>): T? {
        val errors = validate(value)
        issues += errors
        return if (errors.isEmpty()) value else null
    }

    // @end
    fun issue(code: String) = MofuIssue(code, listOf(MofuPathPart.Key(name)))

    fun issuesIn(issues: List<MofuIssue>): List<MofuIssue> =
        if (issues.isEmpty()) emptyList() else issues.filter { (it.path.firstOrNull() as? MofuPathPart.Key)?.name == name }
}

// @if orderText
// JVM String comparison uses UTF-16 units. Compare Unicode scalars, including supplementary characters.
private fun mofuCompareText(a: String, b: String): Int {
    var i = 0
    while (i < a.length && i < b.length) {
        val x = a.codePointAt(i)
        val y = b.codePointAt(i)
        if (x != y) return x.compareTo(y)
        i += if (x > 0xffff) 2 else 1
    }
    return a.length.compareTo(b.length)
}

// @end
// @if orderOptional
private inline fun <T : Any> mofuCompareOptional(a: T?, b: T?, compare: (T, T) -> Int): Int = when {
    a == null -> if (b == null) 0 else -1
    b == null -> 1
    else -> compare(a, b)
}

// @end
// @if orderField
private inline fun <T> mofuCompareField(a: MofuField<T>, b: MofuField<T>, compare: (T, T) -> Int): Int = when {
    a is MofuField.Value && b is MofuField.Value -> compare(a.value, b.value)
    a === b -> 0
    a === MofuField.Missing -> -1
    else -> 1
}

// @end
// @if sameOptional
private inline fun <T : Any> mofuSameOptional(a: T?, b: T?, same: (T, T) -> Boolean): Boolean =
    if (a == null || b == null) a == null && b == null else same(a, b)

// @end
// @if sameField
private inline fun <T> mofuSameField(a: MofuField<T>, b: MofuField<T>, same: (T, T) -> Boolean): Boolean =
    if (a is MofuField.Value && b is MofuField.Value) same(a.value, b.value)
    else a === MofuField.Missing && b === MofuField.Missing

// @end
// @if sameList
private inline fun <T> mofuSameList(a: List<T>, b: List<T>, same: (T, T) -> Boolean): Boolean {
    if (a.size != b.size) return false
    val items = b.iterator()
    return a.all { same(it, items.next()) }
}

// @end
private fun mofuBounds(n: Number, min: Number?, max: Number?, low: String, high: String): List<MofuIssue> =
    when {
        min != null && n.toDouble() < min.toDouble() -> listOf(MofuIssue(low, limit = min))
        max != null && n.toDouble() > max.toDouble() -> listOf(MofuIssue(high, limit = max))
        else -> emptyList()
    }

// A successful read can itself contain null.
internal class MofuRead<out T>(val value: T)

// Compose typed field validators once. Codecs use the same scalar checks.
internal class MofuRule<T>(
    val check: (T) -> List<MofuIssue>,
    // @if json
    val read: (MofuInput) -> MofuRead<T>?,
    // @end
) {
    fun optional() = MofuRule<T?>(
        check = { it?.let(check) ?: emptyList() },
        // @if json
        read = { it.optional(read) },
        // @end
    )

    fun nullable() = MofuRule<T?>(
        check = { it?.let(check) ?: emptyList() },
        // @if json
        read = { it.nullable(read) },
        // @end
    )

    fun presence() = MofuRule<MofuField<T>>(
        check = { if (it is MofuField.Value) check(it.value) else emptyList() },
        // @if json
        read = { it.presence(read) },
        // @end
    )

    fun array(min: Long? = null, max: Long? = null): MofuRule<List<T>> {
        fun size(n: Int) = mofuBounds(n, min, max, "array.minItems", "array.maxItems")
        return MofuRule(
            check = { items ->
                buildList {
                    addAll(size(items.size))
                    items.forEachIndexed { i, item ->
                        for (issue in check(item)) add(issue.at(MofuPathPart.Index(i)))
                    }
                }
            },
            // @if json
            read = { it.array(::size, read) },
            // @end
        )
    }
}

private object MofuRules {
    // @if textTests
    fun text(
        min: Long? = null, max: Long? = null, format: String? = null,
        test: ((String) -> MofuIssue?)? = null,
    ): MofuRule<String> {
    // @else
    fun text(min: Long? = null, max: Long? = null, format: String? = null): MofuRule<String> {
    // @end
        fun check(s: String): List<MofuIssue> {
            var count = 0
            var i = 0
            while (i < s.length) {
                val c = s[i++]
                if (c.isSurrogate()) {
                    if (!c.isHighSurrogate() || i == s.length || !s[i++].isLowSurrogate()) {
                        return listOf(MofuIssue("text.unicode"))
                    }
                }
                count++
            }
            val errors = mofuBounds(count, min, max, "text.minLength", "text.maxLength")
            if (errors.isNotEmpty()) return errors
            // @if formats
            if (format != null && !MofuFormats.accepts(format, s)) return listOf(MofuIssue("format.$format"))
            // @end
            // @if textTests
            test?.invoke(s)?.let { return listOf(it) }
            // @end
            return emptyList()
        }
        return MofuRule(
            check = ::check,
            // @if json
            read = { it.checked(it.text(), ::check) },
            // @end
        )
    }

    fun integer(min: Long? = null, max: Long? = null): MofuRule<Long> {
        fun check(value: Long): List<MofuIssue> {
            if (value !in -9_007_199_254_740_991L..9_007_199_254_740_991L) return listOf(MofuIssue("integer.unsafe"))
            return mofuBounds(value, min, max, "integer.minimum", "integer.maximum")
        }
        return MofuRule(
            check = ::check,
            // @if json
            read = { it.checked(it.integer(), ::check) },
            // @end
        )
    }

    fun number(min: Double? = null, max: Double? = null): MofuRule<Double> {
        fun check(value: Double): List<MofuIssue> {
            if (!value.isFinite()) return listOf(MofuIssue("type.number"))
            return mofuBounds(value, min, max, "number.minimum", "number.maximum")
        }
        return MofuRule(
            check = ::check,
            // @if json
            read = { it.checked(it.number(), ::check) },
            // @end
        )
    }

    fun boolean() = MofuRule<Boolean>(
        check = { emptyList() },
        // @if json
        read = { it.boolean() },
        // @end
    )
}
