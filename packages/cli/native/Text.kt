/** Explicit input cleanup. Validation never calls normalize. */
enum class MofuText {
    TRIM, ASCII_LOWER, ASCII_UPPER;

    companion object {
        private fun white(c: Char) = when (c.code) {
            in 9..13, 32, 133, 160, 5760, in 8192..8202, 8232, 8233, 8239, 8287, 12288 -> true
            else -> false
        }

        internal fun isTrimmed(text: String): Boolean =
            text.isEmpty() || (!white(text.first()) && !white(text.last()))

        fun normalize(text: String, vararg steps: MofuText): String = steps.fold(text) { input, step ->
            when (step) {
                TRIM -> input.trim(::white)
                ASCII_LOWER, ASCII_UPPER -> {
                    val range = if (step == ASCII_LOWER) 'A'..'Z' else 'a'..'z'
                    buildString(input.length) {
                        for (c in input) append(if (c in range) (c.code xor 32).toChar() else c)
                    }
                }
            }
        }
    }
}
