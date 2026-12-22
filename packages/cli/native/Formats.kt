private object MofuFormats {
    // @if ulid
    private val ulid = Regex("[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}")
    // @end
    // @if uuid
    private val uuid = Regex("[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}")
    // @end
    // @if calendar
    private val dateShape = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
    // @end
    // @if time
    private val time = Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?")
    // @end
    // @if dateTime
    private val instant = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\\.[0-9]{3})?Z")
    // @end
    // @if email
    private val local = Regex("[a-zA-Z0-9.!#\$%&'*+/=?^_`{|}~-]+")
    // @end
    // @if host
    private val label = Regex("[a-zA-Z0-9-]{1,63}")
    // @end
    // @if host
    private val numeric = Regex("[0-9.]+")
    // @end
    // @if url
    private val invalidURL = Regex("[^A-Za-z0-9._~:/?#@!\$&'()*+,;=%-]|%(?![0-9a-fA-F]{2})")
    // @end
    // @if url
    private val port = Regex("[0-9]{1,5}")
    // @end

    fun accepts(format: String, s: String): Boolean = when (format) {
        // @if date
        "date" -> date(s)
        // @end
        // @if time
        "time" -> time.matches(s)
        // @end
        // @if dateTime
        "dateTime" -> instant.matches(s) && date(s.substring(0, 10))
        // @end
        // @if uuid
        "uuid" -> uuid.matches(s)
        // @end
        // @if ulid
        "ulid" -> ulid.matches(s)
        // @end
        // @if base64
        "base64" -> base64(s)
        // @end
        // @if ipv4
        "ipv4" -> numeric.matches(s) && host(s, false)
        // @end
        // @if hostname
        "hostname" -> s.any { it in 'a'..'z' || it in 'A'..'Z' } && host(s, false)
        // @end
        // @if slug
        "slug" -> s.isNotEmpty() && s.first() != '-' && s.last() != '-' && "--" !in s &&
            s.all { it in 'a'..'z' || it in '0'..'9' || it == '-' }
        // @end
        // @if email
        "email" -> email(s)
        // @end
        // @if url
        "url" -> url(s)
        // @end
        else -> false
    }

    // @if time
    fun timeKey(s: String) = if (s.length == 5) "$s:00" else s
    // @end
    // @if dateTime
    fun dateTimeKey(s: String) = if (s.length == 20) s.dropLast(1) + ".000Z" else s
    // @end

    // @if base64
    private fun base64(s: String): Boolean {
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
    // @end

    // @if calendar
    private fun date(s: String): Boolean {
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
    // @end

    // @if host
    private fun host(s: String, mail: Boolean): Boolean {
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
    // @end

    // @if email
    private fun email(s: String): Boolean {
        val at = s.indexOf('@')
        if (s.length > 254 || at !in 1..64) return false
        val name = s.substring(0, at)
        return local.matches(name) && !name.startsWith('.') && !name.endsWith('.') && ".." !in name &&
            host(s.substring(at + 1), true)
    }
    // @end

    // @if url
    private fun url(s: String): Boolean {
        if (invalidURL.containsMatchIn(s) || s.indexOf('#') != s.lastIndexOf('#')) return false
        val start = when {
            s.startsWith("https://", ignoreCase = true) -> 8
            s.startsWith("http://", ignoreCase = true) -> 7
            else -> return false
        }
        val parts = s.substring(start).takeWhile { it !in "/?#" }.split(':')
        return parts.size <= 2 && host(parts[0], false) &&
            (parts.size == 1 || (port.matches(parts[1]) && parts[1].toInt() in 1..65535))
    }
    // @end
}
