package dev.mofustack.schema

import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

/** A UTC instant from the year 1 to 9999 with nanosecond precision. */
public class MofuInstant private constructor(public val value: Instant) : Comparable<MofuInstant> {
    /** Seconds since 1970, rounded down. */
    public val seconds: Long get() = value.epochSecond

    /** The rest of the second, which is never negative. */
    public val nanoseconds: Int get() = value.nano

    /** Null when milliseconds cannot represent this instant exactly. */
    public val exactEpochMilliseconds: Long?
        get() = if (nanoseconds % 1_000_000 == 0) floorEpochMilliseconds else null
    public val floorEpochMilliseconds: Long get() = value.toEpochMilli()

    /** The one spelling that JSON uses, always in UTC with nine fractional digits. */
    override fun toString(): String = format.format(value)
    override fun compareTo(other: MofuInstant): Int = value.compareTo(other.value)
    override fun equals(other: Any?): Boolean = other is MofuInstant && value == other.value
    override fun hashCode(): Int = value.hashCode()

    public companion object {
        private val literal = Regex(
            "([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,9})?)(Z|[+-][0-9]{2}:[0-9]{2})"
        )
        private val format = DateTimeFormatter
            .ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSSSSS'Z'", Locale.ROOT).withZone(ZoneOffset.UTC)

        public fun ofEpochSecond(seconds: Long, nanoseconds: Int = 0): Result<MofuInstant> {
            if (seconds !in -62_135_596_800L..253_402_300_799L || nanoseconds !in 0..999_999_999) {
                return failure("instant.range")
            }
            return Result.success(MofuInstant(Instant.ofEpochSecond(seconds, nanoseconds.toLong())))
        }

        public fun ofEpochMilli(value: Long): Result<MofuInstant> {
            val instant = Instant.ofEpochMilli(value)
            return ofEpochSecond(instant.epochSecond, instant.nano)
        }

        /** Read text with an offset such as `2028-03-01T09:00:00+09:00`. */
        public fun parse(text: String): Result<MofuInstant> {
            val match = literal.matchEntire(text) ?: return failure("instant.syntax")
            val (local, zone) = match.destructured
            val value = try {
                LocalDateTime.parse(local)
            } catch (_: DateTimeParseException) {
                return failure("instant.syntax")
            }
            if (value.year == 0 || zone == "-00:00") return failure("instant.syntax")
            val offset = if (zone == "Z") 0 else {
                val h = zone.substring(1, 3).toInt()
                val m = zone.substring(4, 6).toInt()
                if (h > 23 || m > 59) return failure("instant.syntax")
                (h * 60 + m) * (if (zone[0] == '-') -60 else 60)
            }
            return ofEpochSecond(value.toEpochSecond(ZoneOffset.UTC) - offset, value.nano)
        }
    }
}
