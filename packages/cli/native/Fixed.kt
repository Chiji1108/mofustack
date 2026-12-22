/** Exact decimal with __P__ total and __S__ fractional digits. */
@JvmInline
value class __TYPE__ private constructor(val value: java.math.BigDecimal) : Comparable<__TYPE__> {
    val unscaled: java.math.BigInteger get() = value.unscaledValue()
    override fun toString(): String = value.toPlainString()
    override fun compareTo(other: __TYPE__): Int = value.compareTo(other.value)

    companion object {
        fun parse(text: String): Result<__TYPE__> =
            mofuDecimal(text, __P__, __S__).map { __TYPE__(it) }

        fun rounded(text: String, mode: MofuRounding): Result<__TYPE__> =
            mofuDecimal(text, __P__, __S__, mode).map { __TYPE__(it) }

        fun fromUnscaled(value: java.math.BigInteger): Result<__TYPE__> {
            val n = java.math.BigDecimal(value, __S__)
            if (n.precision() > __P__) return mofuFailure("decimal.precision", __P__ - __S__)
            return Result.success(__TYPE__(n))
        }
    }
}
