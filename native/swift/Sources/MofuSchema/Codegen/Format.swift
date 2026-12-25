/// The syntax of a text field.
@_spi(Codegen) public enum MofuFormat: String, Sendable {
    case email, url, uuid, date, time, dateTime, ipv4, hostname, slug, ulid, base64

    private typealias Bytes = ArraySlice<UInt8>

    /// One spelling for all texts with the same meaning.
    func key(_ value: String) -> String {
        switch self {
        case .time: value.utf8.count == 5 ? value + ":00" : value
        case .dateTime: value.utf8.count == 20 ? String(value.dropLast()) + ".000Z" : value
        default: canonical(value)
        }
    }

    /// The spelling that identifiers store.
    func canonical(_ value: String) -> String {
        switch self {
        case .uuid, .hostname: value.lowercased()
        case .ulid: value.uppercased()
        default: value
        }
    }

    func accepts(_ text: String) -> Bool {
        let bytes = Array(text.utf8)
        switch self {
        case .date: return Self.date(bytes[...])
        case .time: return Self.time(bytes[...])
        case .dateTime:
            return (bytes.count == 20 || bytes.count == 24) && bytes[10] == 84 && bytes.last == 90
                && Self.date(bytes[..<10]) && Self.time(bytes[11..<19])
                && (bytes.count == 20 || (bytes[19] == 46 && bytes[20..<23].allSatisfy(Self.digit)))
        case .base64:
            guard bytes.count % 4 == 0 else { return false }
            let body = bytes.prefix(while: { $0 != 61 })
            guard body.allSatisfy({ Self.digit($0) || Self.alpha($0) || $0 == 43 || $0 == 47 }) else { return false }
            if body.count == bytes.count { return true }
            guard let last = body.last else { return false }
            switch bytes.count - body.count {
            case 1: return "AEIMQUYcgkosw048".utf8.contains(last)
            case 2: return bytes.last == 61 && "AQgw".utf8.contains(last)
            default: return false
            }
        case .ipv4: return bytes.allSatisfy { Self.digit($0) || $0 == 46 } && Self.host(bytes[...], mail: false)
        case .hostname: return bytes.contains(where: Self.alpha) && Self.host(bytes[...], mail: false)
        case .ulid:
            guard bytes.count == 26, (48...55).contains(bytes[0]) else { return false }
            return bytes.allSatisfy { Self.digit($0) || (Self.alpha($0) && !"ilou".utf8.contains($0 | 32)) }
        case .slug:
            var hyphen = true
            for c in bytes {
                if c == 45 {
                    if hyphen { return false }
                    hyphen = true
                } else {
                    guard Self.digit(c) || (97...122).contains(c) else { return false }
                    hyphen = false
                }
            }
            return !hyphen
        case .uuid:
            guard bytes.count == 36 else { return false }
            for (i, b) in bytes.enumerated() {
                if [8, 13, 18, 23].contains(i) ? b != 45 : !Self.hex(b) { return false }
            }
            return true
        case .email:
            guard bytes.count <= 254, let i = bytes.firstIndex(of: 64), (1...64).contains(i) else { return false }
            let local = bytes[..<i]
            var dot = true
            for b in local {
                if (dot && b == 46) || !(Self.alpha(b) || Self.digit(b) || ".!#$%&'*+/=?^_`{|}~-".utf8.contains(b)) {
                    return false
                }
                dot = b == 46
            }
            return !dot && Self.host(bytes[(i + 1)...], mail: true)
        case .url: return Self.url(bytes)
        }
    }

    private static func digit(_ b: UInt8) -> Bool { (48...57).contains(b) }
    private static func alpha(_ b: UInt8) -> Bool { (97...122).contains(b | 32) }
    private static func hex(_ b: UInt8) -> Bool { digit(b) || (97...102).contains(b | 32) }

    private static func decimal(_ s: Bytes) -> Int {
        guard !s.isEmpty, s.allSatisfy(digit) else { return -1 }
        return s.reduce(0) { $0 * 10 + Int($1) - 48 }
    }

    private static func date(_ s: Bytes) -> Bool {
        guard s.count == 10, s[s.startIndex + 4] == 45, s[s.startIndex + 7] == 45 else { return false }
        let year = decimal(s.prefix(4))
        let month = decimal(s.dropFirst(5).prefix(2))
        let day = decimal(s.suffix(2))
        let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
        let days = month == 2 ? (leap ? 29 : 28) : ([4, 6, 9, 11].contains(month) ? 30 : 31)
        return year > 0 && (1...12).contains(month) && (1...days).contains(day)
    }

    private static func time(_ s: Bytes) -> Bool {
        guard (s.count == 5 || s.count == 8), s[s.startIndex + 2] == 58,
              (0...23).contains(decimal(s.prefix(2))),
              (0...59).contains(decimal(s.dropFirst(3).prefix(2))) else { return false }
        return s.count == 5 || (s[s.startIndex + 5] == 58 && (0...59).contains(decimal(s.suffix(2))))
    }

    private static func host(_ s: Bytes, mail: Bool) -> Bool {
        guard (1...253).contains(s.count) else { return false }
        let labels = s.split(separator: 46, omittingEmptySubsequences: false)
        if mail && labels.count < 2 { return false }
        if s.allSatisfy({ digit($0) || $0 == 46 }) {
            return !mail && labels.count == 4 && labels.allSatisfy {
                (1...3).contains($0.count) && ($0.count == 1 || $0.first != 48) && (0...255).contains(decimal($0))
            }
        }
        return labels.allSatisfy { label in
            (1...63).contains(label.count) && label.first != 45 && label.last != 45
                && label.allSatisfy { alpha($0) || digit($0) || $0 == 45 }
        }
    }

    private static func url(_ s: [UInt8]) -> Bool {
        let prefix = s.prefix(8).map { alpha($0) ? ($0 | 32) : $0 }
        let offset: Int
        if prefix.starts(with: "https://".utf8) { offset = 8 }
        else if prefix.starts(with: "http://".utf8) { offset = 7 }
        else { return false }
        var fragment = false
        for (i, b) in s.enumerated() {
            if !(alpha(b) || digit(b) || "._~:/?#@!$&'()*+,;=%-".utf8.contains(b)) { return false }
            if b == 37 && (i + 2 >= s.count || !hex(s[i + 1]) || !hex(s[i + 2])) { return false }
            if b == 35 {
                if fragment { return false }
                fragment = true
            }
        }
        let authority = s[offset...].prefix { ![47, 63, 35].contains($0) }
        let parts = authority.split(separator: 58, omittingEmptySubsequences: false)
        guard parts.count <= 2, let domain = parts.first, host(domain, mail: false) else { return false }
        return parts.count == 1 || (parts[1].count <= 5 && (1...65535).contains(decimal(parts[1])))
    }
}
