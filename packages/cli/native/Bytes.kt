/** Immutable boundary around ByteArray with content equality. */
class MofuBytes private constructor(private val bytes: ByteArray) {
    val size: Int get() = bytes.size
    fun toByteArray(): ByteArray = bytes.copyOf()
    override fun equals(other: Any?): Boolean = other is MofuBytes && bytes.contentEquals(other.bytes)
    override fun hashCode(): Int = bytes.contentHashCode()
    override fun toString(): String = "MofuBytes($size)"
    // @if orderBytes
    fun compareTo(other: MofuBytes): Int {
        for (i in 0 until minOf(size, other.size)) {
            val cmp = bytes[i].toUByte().compareTo(other.bytes[i].toUByte())
            if (cmp != 0) return cmp
        }
        return size.compareTo(other.size)
    }

    // @end
    fun toBase64(): String = kotlin.io.encoding.Base64.encode(bytes)

    companion object {
        fun of(bytes: ByteArray): MofuBytes = MofuBytes(bytes.copyOf())

        fun fromBase64(text: String): Result<MofuBytes> {
            val bytes = try {
                kotlin.io.encoding.Base64.decode(text)
            } catch (_: IllegalArgumentException) {
                return mofuFailure("bytes.base64")
            }
            val result = MofuBytes(bytes)
            if (result.toBase64() != text) return mofuFailure("bytes.base64")
            return Result.success(result)
        }
    }
}

private fun mofuBytes(min: Long? = null, max: Long? = null) =
    mofuExact(MofuBytes::fromBase64) { mofuBounds(it.size, min, max, "bytes.minLength", "bytes.maxLength") }
