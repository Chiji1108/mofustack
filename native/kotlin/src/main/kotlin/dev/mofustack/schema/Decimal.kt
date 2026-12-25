package dev.mofustack.schema

import dev.mofustack.schema.codegen.MofuCodegenApi
import java.math.BigDecimal
import java.math.BigInteger

/** How to drop digits. A conversion without a mode never drops any. */
public enum class MofuRounding { HALF_EVEN, HALF_AWAY, TRUNCATE }

/** A generated decimal with a fixed number of fractional digits, such as `MofuDecimal12x2`. */
public interface MofuDecimal<T : MofuDecimal<T>> : Comparable<T> {
    public val value: BigDecimal

    /** All digits without the point, such as 1234 for 12.34. */
    public val unscaled: BigInteger get() = value.unscaledValue()

    override fun compareTo(other: T): Int = value.compareTo(other.value)
}

/** The companion of a generated decimal. */
public abstract class MofuDecimalType<T : MofuDecimal<T>>(
    /** The number of digits in all. */
    public val precision: Int,
    /** The number of digits after the point. */
    public val scale: Int,
) {
    @MofuCodegenApi
    protected abstract fun wrap(value: BigDecimal): T

    /** Read text such as `12.5`. Fails rather than dropping digits. */
    public fun parse(text: String): Result<T> = convert(text, null)

    /** Read text and round what does not fit after the point. */
    public fun rounded(text: String, mode: MofuRounding): Result<T> = convert(text, mode)

    /** Read all digits without the point. */
    public fun fromUnscaled(value: BigInteger): Result<T> = checked(BigDecimal(value, scale))

    private fun checked(value: BigDecimal): Result<T> =
        if (value.precision() > precision) failure("decimal.precision", precision - scale)
        else Result.success(wrap(value))

    private fun convert(text: String, rounding: MofuRounding?): Result<T> {
        if (!literal.matches(text)) return failure("decimal.syntax")
        val whole = text.substringBefore('.').removePrefix("-").trimStart('0')
        if (whole.length > precision - scale) return failure("decimal.precision", precision - scale)
        val fraction = text.substringAfter('.', "").trimEnd('0')
        if (fraction.length > scale && rounding == null) return failure("decimal.scale", scale)
        var digits = (whole.ifEmpty { "0" } + fraction.take(scale).padEnd(scale, '0')).toBigInteger()
        if (fraction.length > scale && rounding != MofuRounding.TRUNCATE) {
            val first = fraction[scale]
            // Trailing zeros have been removed. Any remaining tail puts a 5 strictly above a tie.
            val upOnTie = rounding == MofuRounding.HALF_AWAY || digits.testBit(0)
            if (first > '5' || first == '5' && (upOnTie || fraction.length > scale + 1)) digits += BigInteger.ONE
        }
        return checked(BigDecimal(if (text.startsWith('-')) -digits else digits, scale))
    }

    private companion object {
        val literal = Regex("-?[0-9]+(?:\\.[0-9]+)?")
    }
}
