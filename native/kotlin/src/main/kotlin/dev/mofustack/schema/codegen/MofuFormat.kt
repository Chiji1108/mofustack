package dev.mofustack.schema.codegen

private val dateShape = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
private val timeShape = Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?")
private val dateTimeShape =
    Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\\.[0-9]{3})?Z")
private val uuidShape = Regex("[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}")
private val ulidShape = Regex("[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}")
private val mailbox = Regex("[a-zA-Z0-9.!#\$%&'*+/=?^_`{|}~-]+")
private val label = Regex("[a-zA-Z0-9-]{1,63}")
private val numeric = Regex("[0-9.]+")
private val outsideURL = Regex("[^A-Za-z0-9._~:/?#@!\$&'()*+,;=%-]|%(?![0-9a-fA-F]{2})")
private val port = Regex("[0-9]{1,5}")

/** The formats of text. Each accepts the same strings on every platform. */
@MofuCodegenApi
public enum class MofuFormat(internal val wire: String, internal val accepts: (String) -> Boolean) {
    DATE("date", ::isDate),
    TIME("time", timeShape::matches),
    DATE_TIME("dateTime", { dateTimeShape.matches(it) && isDate(it.substring(0, 10)) }),
    UUID("uuid", uuidShape::matches),
    ULID("ulid", ulidShape::matches),
    BASE64("base64", ::isBase64),
    IPV4("ipv4", { numeric.matches(it) && isHost(it) }),
    HOSTNAME("hostname", { s -> s.any { it in 'a'..'z' || it in 'A'..'Z' } && isHost(s) }),
    SLUG("slug", { s ->
        s.isNotEmpty() && s.first() != '-' && s.last() != '-' && "--" !in s &&
            s.all { it in 'a'..'z' || it in '0'..'9' || it == '-' }
    }),
    EMAIL("email", ::isEmail),
    URL("url", ::isURL);

    /** The spelling that an identifier keeps. */
    internal fun canonical(text: String): String = when (this) {
        UUID, HOSTNAME -> text.lowercase()
        ULID -> text.uppercase()
        else -> text
    }

    /** A spelling that differs only if the meaning does. */
    internal fun key(text: String): String = when (this) {
        TIME -> if (text.length == 5) "$text:00" else text
        DATE_TIME -> if (text.length == 20) text.dropLast(1) + ".000Z" else text
        else -> canonical(text)
    }
}

private fun isDate(s: String): Boolean {
    if (!dateShape.matches(s)) return false
    val y = s.substring(0, 4).toInt()
    val m = s.substring(5, 7).toInt()
    val d = s.substring(8).toInt()
    val leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)
    val days = when (m) {
        2 -> if (leap) 29 else 28
        4, 6, 9, 11 -> 30
        else -> 31
    }
    return y > 0 && m in 1..12 && d in 1..days
}

/** Standard Base64 with its padding and without unused bits. */
private fun isBase64(s: String): Boolean {
    if (s.length % 4 != 0) return false
    for ((i, c) in s.withIndex()) {
        if (c == '=') return when (s.length - i) {
            1 -> s[i - 1] in "AEIMQUYcgkosw048"
            2 -> s.last() == '=' && s[i - 1] in "AQgw"
            else -> false
        }
        if (c !in 'A'..'Z' && c !in 'a'..'z' && c !in '0'..'9' && c != '+' && c != '/') return false
    }
    return true
}

/** A domain name or an IPv4 address. Mail needs a domain with a dot. */
private fun isHost(s: String, mail: Boolean = false): Boolean {
    if (s.length !in 1..253) return false
    val labels = s.split('.')
    if (mail && labels.size < 2) return false
    if (numeric.matches(s)) {
        return !mail && labels.size == 4 && labels.all {
            it.length in 1..3 && (it.length == 1 || it.first() != '0') && it.toInt() <= 255
        }
    }
    return labels.all { label.matches(it) && !it.startsWith('-') && !it.endsWith('-') }
}

private fun isEmail(s: String): Boolean {
    val at = s.indexOf('@')
    if (s.length > 254 || at !in 1..64) return false
    val name = s.substring(0, at)
    return mailbox.matches(name) && !name.startsWith('.') && !name.endsWith('.') && ".." !in name &&
        isHost(s.substring(at + 1), mail = true)
}

private fun isURL(s: String): Boolean {
    if (outsideURL.containsMatchIn(s) || s.indexOf('#') != s.lastIndexOf('#')) return false
    val start = when {
        s.startsWith("https://", ignoreCase = true) -> 8
        s.startsWith("http://", ignoreCase = true) -> 7
        else -> return false
    }
    val parts = s.substring(start).takeWhile { it !in "/?#" }.split(':')
    return parts.size <= 2 && isHost(parts[0]) &&
        (parts.size == 1 || (port.matches(parts[1]) && parts[1].toInt() in 1..65535))
}
