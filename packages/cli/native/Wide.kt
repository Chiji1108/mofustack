private val mofuIntegerLiteral = Regex("0|-?[1-9][0-9]*")

private fun <T : Comparable<T>> mofuWide(
    min: T?, max: T?, range: String, convert: (String) -> T?,
): MofuRule<T> = mofuExact(
    parse = { text ->
        if (!mofuIntegerLiteral.matches(text)) mofuFailure("integer.syntax")
        else convert(text)?.let { Result.success(it) } ?: mofuFailure(range)
    },
    check = { value ->
        when {
            min != null && value < min -> listOf(MofuIssue("wide.minimum", exactLimit = min.toString()))
            max != null && value > max -> listOf(MofuIssue("wide.maximum", exactLimit = max.toString()))
            else -> emptyList()
        }
    }
)
