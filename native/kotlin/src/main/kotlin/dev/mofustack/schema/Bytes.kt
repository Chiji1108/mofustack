package dev.mofustack.schema

import kotlin.io.encoding.Base64

/** Binary data that nobody can change, with equality by content. */
public class MofuBytes private constructor(private val bytes: ByteArray) : Comparable<MofuBytes> {
    public val size: Int get() = bytes.size

    /** A copy of the data. */
    public fun toByteArray(): ByteArray = bytes.copyOf()

    public fun toBase64(): String = Base64.encode(bytes)

    override fun compareTo(other: MofuBytes): Int {
        for (i in 0 until minOf(size, other.size)) {
            val order = bytes[i].toUByte().compareTo(other.bytes[i].toUByte())
            if (order != 0) return order
        }
        return size.compareTo(other.size)
    }

    override fun equals(other: Any?): Boolean = other is MofuBytes && bytes.contentEquals(other.bytes)
    override fun hashCode(): Int = bytes.contentHashCode()
    override fun toString(): String = "MofuBytes($size)"

    public companion object {
        /** Copy an array. */
        public fun of(bytes: ByteArray): MofuBytes = MofuBytes(bytes.copyOf())

        /** Read standard Base64 with its padding. */
        public fun fromBase64(text: String): Result<MofuBytes> {
            val bytes = try {
                Base64.decode(text)
            } catch (_: IllegalArgumentException) {
                return failure("bytes.base64")
            }
            val result = MofuBytes(bytes)
            return if (result.toBase64() == text) Result.success(result) else failure("bytes.base64")
        }
    }
}
