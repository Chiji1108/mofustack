package dev.mofustack.schema.codegen

import dev.mofustack.schema.EmojiTable
import dev.mofustack.schema.EmojiTable.ROOT
import kotlin.io.encoding.Base64

/** Emoji of one Unicode version, whatever tables the platform has. */
internal object Emoji {
    private val data = Base64.decode(EmojiTable.BASE64)

    private fun byte(i: Int) = data[i].toInt() and 255
    private fun word(i: Int) = byte(i) * 256 + byte(i + 1)

    // The table is an automaton. Its states come first, then the edges sorted by code point.
    fun matches(text: String, allowUnqualified: Boolean): Boolean {
        var state = ROOT
        var index = 0
        while (index < text.length) {
            val n = text.codePointAt(index)
            index += Character.charCount(n)
            var low = word(2 * state) shr 2
            var high = word(2 * state + 2) shr 2
            state = -1
            while (low < high) {
                val mid = (low + high) / 2
                val i = (ROOT + 2) * 2 + mid * 5
                val start = word(i) * 256 + byte(i + 2)
                val edge = word(i + 3)
                if (n < start) high = mid
                else if (n > start + (edge shr 9)) low = mid + 1
                else {
                    state = edge and 511
                    break
                }
            }
            if (state < 0) return false
        }
        val status = word(2 * state) and 3
        return status == 1 || (status == 2 && allowUnqualified)
    }
}
