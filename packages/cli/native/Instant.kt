/** A UTC instant with nanosecond precision and a nonnegative fractional part. */
class MofuInstant private constructor(val value: java.time.Instant) : Comparable<MofuInstant> {
    val seconds: Long get() = value.epochSecond
    val nanoseconds: Int get() = value.nano
    /** Null when milliseconds cannot represent this instant exactly. */
    val exactEpochMilliseconds: Long? get() = if (nanoseconds % 1_000_000 == 0) floorEpochMilliseconds else null
    val floorEpochMilliseconds: Long get() = value.toEpochMilli()
    override fun toString(): String = format.format(value)
    override fun compareTo(other: MofuInstant): Int = value.compareTo(other.value)
    override fun equals(other: Any?): Boolean = other is MofuInstant && value == other.value
    override fun hashCode(): Int = value.hashCode()

    companion object {
        private val literal = Regex(
            "([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,9})?)(Z|[+-][0-9]{2}:[0-9]{2})"
        )
        private val format = java.time.format.DateTimeFormatter
            .ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSSSSS'Z'", java.util.Locale.ROOT)
            .withZone(java.time.ZoneOffset.UTC)

        fun ofEpochSecond(seconds: Long, nanoseconds: Int = 0): Result<MofuInstant> {
            if (seconds !in -62_135_596_800L..253_402_300_799L || nanoseconds !in 0..999_999_999) {
                return mofuFailure("instant.range")
            }
            return Result.success(MofuInstant(java.time.Instant.ofEpochSecond(seconds, nanoseconds.toLong())))
        }

        fun ofEpochMilli(value: Long): Result<MofuInstant> {
            val instant = java.time.Instant.ofEpochMilli(value)
            return ofEpochSecond(instant.epochSecond, instant.nano)
        }

        fun parse(text: String): Result<MofuInstant> {
            val match = literal.matchEntire(text) ?: return mofuFailure("instant.syntax")
            val (local, zone) = match.destructured
            val value = try {
                java.time.LocalDateTime.parse(local)
            } catch (_: java.time.format.DateTimeParseException) {
                return mofuFailure("instant.syntax")
            }
            if (value.year == 0 || zone == "-00:00") return mofuFailure("instant.syntax")
            val offset = if (zone == "Z") 0 else {
                val h = zone.substring(1, 3).toInt()
                val m = zone.substring(4, 6).toInt()
                if (h > 23 || m > 59) return mofuFailure("instant.syntax")
                (h * 60 + m) * (if (zone[0] == '-') -60 else 60)
            }
            return ofEpochSecond(value.toEpochSecond(java.time.ZoneOffset.UTC) - offset, value.nano)
        }
    }
}
