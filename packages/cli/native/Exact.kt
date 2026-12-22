// Exact values. Construction failures carry the same diagnostics as nested wire fields.
private fun <T> mofuExact(
    parse: (String) -> Result<T>,
    check: (T) -> List<MofuIssue> = { emptyList() },
): MofuRule<T> = MofuRule(
    check = check,
    // @if json
    read = { input ->
        input.text()?.let { text ->
            val value = parse(text.value).getOrElse { error ->
                if (error !is MofuValidationException) throw error
                input.append(error.issues)
                return@let null
            }
            input.checked(MofuRead(value), check)
        }
    },
    // @end
)
