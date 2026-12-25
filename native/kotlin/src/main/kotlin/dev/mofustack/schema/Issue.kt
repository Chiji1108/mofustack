package dev.mofustack.schema

import kotlinx.serialization.SerializationException

/** One step from a model to the value inside it that an issue is about. */
public sealed interface MofuPathPart {
    public data class Key(val name: String) : MofuPathPart
    public data class Index(val index: Int) : MofuPathPart
}

/** The languages that built-in messages come in. */
public enum class MofuLocale { EN, JA }

/** One broken rule. The code stays the same in every language, so your app can match on it. */
public data class MofuIssue(
    /** A stable name such as `text.minLength`. */
    val code: String,
    /** Where the value is, starting at the model that was checked. */
    val path: List<MofuPathPart> = emptyList(),
    /** The limit that a length or a number broke. */
    val limit: Number? = null,
    /** The field on the other side of a broken comparison. */
    val other: String? = null,
    /** A limit with more digits than [limit] can hold. */
    val exactLimit: String? = null,
    /** The text or the choices that were expected. */
    val expected: String? = null,
) {
    /**
     * Text for people. A [template] of your own can use `{limit}`, `{other}` and `{expected}`.
     * An issue of your own without a template reads as its code.
     */
    public fun message(locale: MofuLocale = MofuLocale.EN, template: String? = null): String {
        val builtin = if (template == null) builtinMessage(code) else null
        val pattern = template ?: builtin?.run { if (locale == MofuLocale.JA) second else first } ?: code
        val amount = exactLimit ?: limit?.let {
            if (it.toDouble() == it.toLong().toDouble()) it.toLong().toString() else it.toString()
        }.orEmpty()
        return pattern.replace("{limit}", amount).replace("{other}", other.orEmpty())
            .replace("{expected}", expected.orEmpty())
    }

    internal fun concerns(field: String) = (path.firstOrNull() as? MofuPathPart.Key)?.name == field
}

/** Everything that was wrong with a value. */
public class MofuValidationException(public val issues: List<MofuIssue>) : SerializationException(
    issues.joinToString("\n") { issue ->
        val path = issue.path.joinToString("") {
            when (it) {
                is MofuPathPart.Key -> ".${it.name}"
                is MofuPathPart.Index -> "[${it.index}]"
            }
        }
        "$$path [${issue.code}] ${issue.message()}"
    },
)

internal fun <T> failure(code: String, limit: Number? = null): Result<T> = failure(listOf(MofuIssue(code, limit = limit)))

internal fun <T> failure(issues: List<MofuIssue>): Result<T> = Result.failure(MofuValidationException(issues))

/** The issues that made a conversion fail. */
internal val Throwable.issues: List<MofuIssue>
    get() = if (this is MofuValidationException) issues else throw this

/** Report a value of its parent. Everything that was added since [from] gets one more step in its path. */
internal fun MutableList<MofuIssue>.nest(from: Int, part: MofuPathPart) {
    for (i in from until size) this[i] = this[i].copy(path = listOf(part) + this[i].path)
}
