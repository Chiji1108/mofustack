private val mofuDecimalLiteral = Regex("-?[0-9]+(?:\\.[0-9]+)?")

/** Discard fractional digits only when an explicit mode is supplied. */
enum class MofuRounding { HALF_EVEN, HALF_AWAY, TRUNCATE }

private fun mofuDecimal(
    text: String, precision: Int, scale: Int, rounding: MofuRounding? = null,
): Result<java.math.BigDecimal> {
    if (!mofuDecimalLiteral.matches(text)) return mofuFailure("decimal.syntax")
    val whole = text.substringBefore('.').removePrefix("-").trimStart('0')
    if (whole.length > precision - scale) return mofuFailure("decimal.precision", precision - scale)
    val fraction = text.substringAfter('.', "").trimEnd('0')
    if (fraction.length > scale && rounding == null) return mofuFailure("decimal.scale", scale)
    val digits = whole.ifEmpty { "0" } + fraction.take(scale).padEnd(scale, '0')
    var coefficient = digits.toBigInteger()
    if (fraction.length > scale && rounding != MofuRounding.TRUNCATE) {
        val first = fraction[scale]
        // Trailing zeros have been removed. Any remaining tail puts a 5 strictly above a tie.
        val upOnTie = rounding == MofuRounding.HALF_AWAY || coefficient.testBit(0)
        if (first > '5' || first == '5' && (upOnTie || fraction.length > scale + 1)) {
            coefficient += java.math.BigInteger.ONE
        }
    }
    if (text.startsWith('-')) coefficient = -coefficient
    val value = java.math.BigDecimal(coefficient, scale)
    if (value.precision() > precision) return mofuFailure("decimal.precision", precision - scale)
    return Result.success(value)
}

// @if decimalBounds
private fun <T> mofuDecimalBounds(
    minimum: String?, maximum: String?, decimal: (T) -> java.math.BigDecimal,
): (T) -> List<MofuIssue> {
    val min = minimum?.toBigDecimal()
    val max = maximum?.toBigDecimal()
    return {
        val value = decimal(it)
        when {
            min != null && value < min -> listOf(MofuIssue("decimal.minimum", exactLimit = minimum))
            max != null && value > max -> listOf(MofuIssue("decimal.maximum", exactLimit = maximum))
            else -> emptyList()
        }
    }
}
// @end
