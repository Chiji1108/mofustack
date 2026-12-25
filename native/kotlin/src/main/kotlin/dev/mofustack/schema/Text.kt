package dev.mofustack.schema

/** Explicit input cleanup. Validation never calls normalize. */
public enum class MofuText {
    /** Remove white space at both ends. */
    TRIM,

    /** Change A to Z into lower case and leave every other letter alone. */
    ASCII_LOWER,

    /** Change a to z into upper case and leave every other letter alone. */
    ASCII_UPPER;

    public companion object {
        // The white space of Unicode, whatever the version of the platform.
        private fun white(c: Char) = when (c.code) {
            in 9..13, 32, 133, 160, 5760, in 8192..8202, 8232, 8233, 8239, 8287, 12288 -> true
            else -> false
        }

        internal fun isTrimmed(text: String): Boolean =
            text.isEmpty() || (!white(text.first()) && !white(text.last()))

        /** Apply the steps in order. */
        public fun normalize(text: String, vararg steps: MofuText): String = steps.fold(text) { input, step ->
            when (step) {
                TRIM -> input.trim(::white)
                ASCII_LOWER -> input.flipCase('A'..'Z')
                ASCII_UPPER -> input.flipCase('a'..'z')
            }
        }

        private fun String.flipCase(letters: CharRange) =
            String(CharArray(length) { if (this[it] in letters) (this[it].code xor 32).toChar() else this[it] })
    }
}
