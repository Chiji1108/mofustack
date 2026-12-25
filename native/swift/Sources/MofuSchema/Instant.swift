/// UTC seconds since 1970 plus a nonnegative fraction, including for pre-epoch instants.
public struct MofuInstant: Sendable, Hashable, Comparable, CustomStringConvertible {
    public let seconds: Int64
    public let nanoseconds: Int32

    /// Count from 1970 in UTC. Years 1 to 9999 are valid.
    public init(seconds: Int64, nanoseconds: Int32 = 0) throws(MofuValidationError) {
        guard (-62_135_596_800...253_402_300_799).contains(seconds),
              (0..<1_000_000_000).contains(nanoseconds) else { throw MofuValidationError("instant.range") }
        self.seconds = seconds
        self.nanoseconds = nanoseconds
    }

    /// Count milliseconds from 1970, as JavaScript does.
    public init(epochMilliseconds value: Int64) throws(MofuValidationError) {
        let (whole, rest) = value.quotientAndRemainder(dividingBy: 1_000)
        try self.init(seconds: whole - (rest < 0 ? 1 : 0),
                      nanoseconds: Int32((rest + 1_000) % 1_000) * 1_000_000)
    }

    /// Nil when milliseconds cannot represent this instant exactly.
    public var exactEpochMilliseconds: Int64? {
        nanoseconds % 1_000_000 == 0 ? floorEpochMilliseconds : nil
    }

    /// Milliseconds since 1970, rounded down.
    public var floorEpochMilliseconds: Int64 { seconds * 1_000 + Int64(nanoseconds / 1_000_000) }

    /// Read an RFC 3339 timestamp such as `2028-03-01T09:00:00+09:00`.
    public init(_ text: String) throws(MofuValidationError) {
        let invalid = MofuValidationError("instant.syntax")
        guard (20...35).contains(text.utf8.count) else { throw invalid }
        let b = Array(text.utf8)
        func digits(_ start: Int, _ count: Int) throws(MofuValidationError) -> Int {
            var n = 0
            for byte in b[start..<(start + count)] {
                guard (48...57).contains(byte) else { throw invalid }
                n = n * 10 + Int(byte - 48)
            }
            return n
        }
        guard b[4] == 45, b[7] == 45, b[10] == 84, b[13] == 58, b[16] == 58 else { throw invalid }
        let y = try digits(0, 4), m = try digits(5, 2), d = try digits(8, 2)
        let hour = try digits(11, 2), minute = try digits(14, 2), second = try digits(17, 2)
        guard y >= 1, (1...12).contains(m), (1...Self.days(y, m)).contains(d),
              hour < 24, minute < 60, second < 60 else { throw invalid }
        var cursor = 19, nanos = 0
        if b[cursor] == 46 {
            cursor += 1
            let start = cursor
            while cursor < b.count && (48...57).contains(b[cursor]) { cursor += 1 }
            let size = cursor - start
            guard (1...9).contains(size) else { throw invalid }
            nanos = try digits(start, size)
            for _ in size..<9 { nanos *= 10 }
        }
        var offset = 0
        if cursor + 6 == b.count, (b[cursor] == 43 || b[cursor] == 45), b[cursor + 3] == 58 {
            let h = try digits(cursor + 1, 2), min = try digits(cursor + 4, 2)
            guard h < 24, min < 60 else { throw invalid }
            offset = (h * 60 + min) * 60
            if b[cursor] == 45 {
                guard offset != 0 else { throw invalid }
                offset = -offset
            }
        } else if cursor + 1 != b.count || b[cursor] != 90 { throw invalid }
        var day = Self.firstDay(y) + d - 1
        for month in 1..<m { day += Self.days(y, month) }
        let seconds = Int64(day) * 86_400 + Int64(hour * 3600 + minute * 60 + second - offset)
        try self.init(seconds: seconds, nanoseconds: Int32(nanos))
    }

    public static func < (a: Self, b: Self) -> Bool {
        (a.seconds, a.nanoseconds) < (b.seconds, b.nanoseconds)
    }

    private static func firstDay(_ year: Int) -> Int {
        let n = year - 1
        return n * 365 + n / 4 - n / 100 + n / 400 - 719_162
    }

    private static func days(_ year: Int, _ month: Int) -> Int {
        switch month {
        case 2: return year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }

    public var description: String {
        func pad(_ n: Int, _ size: Int = 2) -> String {
            let digits = String(n)
            return String(repeating: "0", count: size - digits.utf8.count) + digits
        }
        let clock = Int((seconds % 86_400 + 86_400) % 86_400)
        var day = Int((seconds - Int64(clock)) / 86_400)
        var y = 1, upper = 10_000
        while upper - y > 1 {
            let mid = (upper + y) / 2
            if Self.firstDay(mid) <= day { y = mid } else { upper = mid }
        }
        day -= Self.firstDay(y)
        var m = 1
        while day >= Self.days(y, m) {
            day -= Self.days(y, m)
            m += 1
        }
        let date = "\(pad(y, 4))-\(pad(m))-\(pad(day + 1))"
        let time = "\(pad(clock / 3600)):\(pad(clock / 60 % 60)):\(pad(clock % 60))"
        return "\(date)T\(time).\(pad(Int(nanoseconds), 9))Z"
    }
}
