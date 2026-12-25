/// Discard fractional digits only when an explicit mode is supplied.
public enum MofuRounding: Sendable { case halfEven, halfAway, truncate }

/// An exact decimal with a fixed number of digits. `MofuDecimal<_12, _2>` has 12 digits, 2 of them after the point.
public struct MofuDecimal<Precision: MofuCount, Scale: MofuCount>:
    Hashable, Comparable, Sendable, CustomStringConvertible
{
    /// All digits without the point. `12.50` has 1250.
    public let unscaled: MofuBigInteger

    /// Read decimal digits. Extra zeros are fine, but no digit is lost silently.
    public init(_ text: String) throws(MofuValidationError) {
        unscaled = try Self.digits(text, nil)
    }

    /// Read decimal digits and round what does not fit after the point.
    public static func rounded(_ text: String, _ mode: MofuRounding) throws(MofuValidationError) -> Self {
        try Self(unscaled: digits(text, mode))
    }

    /// Place the point in an integer. 1250 becomes `12.50`.
    public init(unscaled: MofuBigInteger) throws(MofuValidationError) {
        guard unscaled.description.utf8.drop(while: { $0 == 45 }).count <= Precision.value else {
            throw Self.overflow
        }
        self.unscaled = unscaled
    }

    public static func < (a: Self, b: Self) -> Bool { a.unscaled < b.unscaled }

    public var description: String {
        let scale = Scale.value
        if scale == 0 { return unscaled.description }
        let negative = unscaled.description.hasPrefix("-")
        let digits = unscaled.description.dropFirst(negative ? 1 : 0)
        let padded = String(repeating: "0", count: max(0, scale + 1 - digits.utf8.count)) + digits
        return (negative ? "-" : "") + padded.dropLast(scale) + "." + padded.suffix(scale)
    }

    private static var overflow: MofuValidationError {
        MofuValidationError("decimal.precision", limit: Precision.value - Scale.value)
    }

    private static func digits(_ text: String, _ rounding: MofuRounding?) throws(MofuValidationError) -> MofuBigInteger {
        let precision = Precision.value, scale = Scale.value
        let bytes = text.utf8
        let negative = bytes.first == 45
        let digits = bytes.dropFirst(negative ? 1 : 0)
        let whole = digits.prefix { $0 != 46 }
        var fraction = digits.dropFirst(whole.count)
        if !fraction.isEmpty {
            fraction = fraction.dropFirst()
            guard !fraction.isEmpty else { throw MofuValidationError("decimal.syntax") }
        }
        guard !whole.isEmpty, whole.allSatisfy({ (48...57).contains($0) }),
              fraction.allSatisfy({ (48...57).contains($0) }) else { throw MofuValidationError("decimal.syntax") }
        let major = whole.drop(while: { $0 == 48 })
        guard major.count <= precision - scale else { throw overflow }
        let discarded = fraction.dropFirst(scale)
        if rounding == nil && discarded.contains(where: { $0 != 48 }) {
            throw MofuValidationError("decimal.scale", limit: scale)
        }
        var kept = Array(major)
        kept.append(contentsOf: fraction.prefix(scale))
        kept.append(contentsOf: repeatElement(48, count: max(0, scale - fraction.count)))
        if let first = discarded.first, let rounding, rounding != .truncate {
            let upOnTie = rounding == .halfAway || (kept.last ?? 48) % 2 == 1
            if first > 53 || (first == 53 && (upOnTie || discarded.dropFirst().contains { $0 != 48 })) {
                var i = kept.count
                while i > 0 && kept[i - 1] == 57 {
                    i -= 1
                    kept[i] = 48
                }
                if i > 0 { kept[i - 1] += 1 }
                else if kept.count < precision { kept.insert(49, at: 0) }
                else { throw overflow }
            }
        }
        let significant = kept.drop(while: { $0 == 48 })
        if significant.isEmpty { return MofuBigInteger(unchecked: "0") }
        return MofuBigInteger(unchecked: (negative ? "-" : "") + String(decoding: significant, as: UTF8.self))
    }
}
