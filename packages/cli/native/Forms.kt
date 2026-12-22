class MofuControl<T> internal constructor(
    private val property: MofuProperty<T>,
    private val blank: MofuRead<T>? = null,
    private val convert: (String) -> Result<T>,
) {
    val name: String get() = property.name

    fun issue(code: String) = property.issue(code)

    fun issuesIn(issues: List<MofuIssue>): List<MofuIssue> = property.issuesIn(issues)

    internal fun read(text: String, issues: MutableList<MofuIssue>): MofuRead<T>? {
        fun fail(code: String): Nothing? {
            issues += issue(code)
            return null
        }
        if (text.isEmpty()) return blank ?: fail("required")
        val value = convert(text).getOrElse { error ->
            if (error !is MofuValidationException) throw error
            issues += error.issues.map { it.at(MofuPathPart.Key(name)) }
            return null
        }
        val errors = property.validate(value)
        issues += errors
        return if (errors.isEmpty()) MofuRead(value) else null
    }

    fun validate(text: String): List<MofuIssue> = buildList { read(text, this) }

    fun parse(text: String): Result<T> {
        val issues = mutableListOf<MofuIssue>()
        val value = read(text, issues) ?: return Result.failure(MofuValidationException(issues))
        return Result.success(value.value)
    }
}

private object MofuControls {
    private val integerText = Regex("-?[0-9]+")
    private val numberText = Regex("-?[0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")

    fun integer(text: String): Result<Long> {
        if (!integerText.matches(text)) return mofuFailure("type.integer")
        return text.toLongOrNull()?.let { Result.success(it) } ?: mofuFailure("integer.unsafe")
    }

    fun number(text: String): Result<Double> {
        if (!numberText.matches(text)) return mofuFailure("type.number")
        val n = text.toDoubleOrNull() ?: return mofuFailure("type.number")
        return Result.success(if (n == 0.0) 0.0 else n)
    }
    // @if wide

    private fun <T> wide(text: String, code: String, convert: (String) -> T?): Result<T> {
        if (!integerText.matches(text)) return mofuFailure("integer.syntax")
        val digits = text.removePrefix("-").trimStart('0')
        val canonical = if (digits.isEmpty()) "0" else if (text.startsWith('-')) "-$digits" else digits
        return convert(canonical)?.let { Result.success(it) } ?: mofuFailure(code)
    }

    fun int64(text: String) = wide(text, "int64.range", String::toLongOrNull)
    fun uint64(text: String) = wide(text, "uint64.range", String::toULongOrNull)
    // @end
    // @if big
    fun bigInteger(text: String) = wide(text, "integer.syntax", String::toBigIntegerOrNull)
    // @end
}
