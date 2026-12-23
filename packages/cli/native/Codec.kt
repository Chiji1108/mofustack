private fun <T> MofuProperty<T>.read(fields: MofuObject) = rule.read(fields[name])

private fun <T> MofuProperty<T>.read(fields: MofuObject, fallback: T) =
    fields[name].defaulted(fallback, rule.read)

internal fun <T> mofuDecode(json: JsonElement, read: (MofuInput) -> MofuRead<T>?, restoring: Boolean = false): T {
    val issues = mutableListOf<MofuIssue>()
    val result = read(MofuInput(json, emptyList(), issues, restoring))
    if (result == null || issues.isNotEmpty()) throw MofuValidationException(issues)
    return result.value
}

internal class MofuInput(
    private val raw: JsonElement?,
    private val path: List<MofuPathPart>,
    private val issues: MutableList<MofuIssue>,
    private val restoring: Boolean,
    private val discriminator: String? = null,
) {
    fun issue(code: String, expected: String? = null) {
        issues += MofuIssue(code, path, expected = expected)
    }

    private fun mismatch(code: String): Nothing? {
        issue(when (raw) {
            null -> "required"
            JsonNull -> "not_nullable"
            else -> code
        })
        return null
    }

    fun <T> optional(read: (MofuInput) -> MofuRead<T>?): MofuRead<T?>? =
        if (raw == null) MofuRead(null) else read(this)?.let { MofuRead(it.value) }

    fun <T> nullable(read: (MofuInput) -> MofuRead<T>?): MofuRead<T?>? =
        if (raw === JsonNull) MofuRead(null) else read(this)?.let { MofuRead(it.value) }

    fun <T> presence(read: (MofuInput) -> MofuRead<T>?): MofuRead<MofuField<T>>? =
        if (raw == null) MofuRead(MofuField.Missing) else read(this)?.let { MofuRead(MofuField.Value(it.value)) }

    fun <T> defaulted(value: T, read: (MofuInput) -> MofuRead<T>?): MofuRead<T>? =
        if (raw == null && !restoring) MofuRead(value) else read(this)

    fun <T : Any> enumeration(values: List<T>, wire: (T) -> String): MofuRead<T>? {
        val s = text() ?: return null
        values.firstOrNull { wire(it) == s.value }?.let { return MofuRead(it) }
        issue("enum.value", values.joinToString(transform = wire))
        return null
    }

    fun fields(): MofuObject? {
        if (raw !is JsonObject) return mismatch("type.object")
        return MofuObject(raw, path, issues, restoring, discriminator)
    }

    fun append(errors: List<MofuIssue>) {
        for (issue in errors) issues += issue.copy(path = path + issue.path)
    }

    fun <T> checked(value: MofuRead<T>?, check: (T) -> List<MofuIssue>): MofuRead<T>? {
        if (value == null) return null
        val errors = check(value.value)
        if (errors.isEmpty()) return value
        append(errors)
        return null
    }

    fun text(): MofuRead<String>? {
        if (raw !is JsonPrimitive || !raw.isString) return mismatch("type.text")
        return MofuRead(raw.content)
    }

    fun integer(): MofuRead<Long>? {
        if (raw !is JsonPrimitive || raw.isString) return mismatch("type.integer")
        val n = raw.doubleOrNull ?: return mismatch("type.integer")
        if (n % 1.0 != 0.0) return mismatch("type.integer")
        return MofuRead(n.toLong())
    }

    fun number(): MofuRead<Double>? {
        if (raw !is JsonPrimitive || raw.isString) return mismatch("type.number")
        val n = raw.doubleOrNull ?: return mismatch("type.number")
        return MofuRead(if (n == 0.0) 0.0 else n)
    }

    fun boolean(): MofuRead<Boolean>? {
        if (raw !is JsonPrimitive || raw.isString) return mismatch("type.boolean")
        val b = raw.booleanOrNull ?: return mismatch("type.boolean")
        return MofuRead(b)
    }

    fun <T> array(
        size: (Int) -> List<MofuIssue>, read: (MofuInput) -> MofuRead<T>?,
    ): MofuRead<List<T>>? {
        if (raw !is JsonArray) return mismatch("type.array")
        append(size(raw.size))
        val result = mutableListOf<T>()
        raw.forEachIndexed { i, item ->
            read(MofuInput(item, path + MofuPathPart.Index(i), issues, restoring))?.let { result.add(it.value) }
        }
        return MofuRead(result)
    }
}

internal class MofuObject(
    private val fields: JsonObject,
    private val path: List<MofuPathPart>,
    private val issues: MutableList<MofuIssue>,
    private val restoring: Boolean,
    private val discriminator: String?,
) {
    operator fun get(key: String) = MofuInput(fields[key], path + MofuPathPart.Key(key), issues, restoring)

    fun payload(tag: String) = MofuInput(fields, path, issues, restoring, tag)

    fun checkKeys(vararg known: String) {
        val extra = fields.keys.filter { it != discriminator && it !in known }
        for (key in extra.sorted()) {
            issues += MofuIssue("unknown_key", path + MofuPathPart.Key(key))
        }
    }
}
