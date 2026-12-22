/// Discard fractional digits only when an explicit mode is supplied.
public enum MofuRounding: Sendable { case halfEven, halfAway, truncate }

fileprivate func mofuDecimal(
    _ text: String, precision: Int, scale: Int, rounding: MofuRounding? = nil
) throws(MofuValidationError) -> MofuBigInteger {
    let bytes = text.utf8
    let negative = bytes.first == 45
    let digits = bytes.dropFirst(negative ? 1 : 0)
    let whole = digits.prefix { $0 != 46 }
    var fraction = digits.dropFirst(whole.count)
    if !fraction.isEmpty {
        fraction = fraction.dropFirst()
        guard !fraction.isEmpty else { throw mofuError("decimal.syntax") }
    }
    guard !whole.isEmpty, whole.allSatisfy({ (48...57).contains($0) }),
          fraction.allSatisfy({ (48...57).contains($0) }) else { throw mofuError("decimal.syntax") }
    let major = whole.drop(while: { $0 == 48 })
    guard major.count <= precision - scale else {
        throw mofuError("decimal.precision", limit: precision - scale)
    }
    let discarded = fraction.dropFirst(scale)
    if rounding == nil && discarded.contains(where: { $0 != 48 }) {
        throw mofuError("decimal.scale", limit: scale)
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
            else { throw mofuError("decimal.precision", limit: precision - scale) }
        }
    }
    let significant = kept.drop(while: { $0 == 48 })
    if significant.isEmpty { return MofuBigInteger(unchecked: "0") }
    return MofuBigInteger(unchecked: (negative ? "-" : "") + String(decoding: significant, as: UTF8.self))
}

fileprivate func mofuScaled(_ coefficient: MofuBigInteger, scale: Int) -> String {
    if scale == 0 { return coefficient.description }
    let negative = coefficient.description.hasPrefix("-")
    let digits = coefficient.description.dropFirst(negative ? 1 : 0)
    let padded = String(repeating: "0", count: max(0, scale + 1 - digits.utf8.count)) + digits
    return (negative ? "-" : "") + padded.dropLast(scale) + "." + padded.suffix(scale)
}

// @if decimalBounds
fileprivate func mofuDecimalBounds(
    _ value: MofuBigInteger, min: (String, String)?, max: (String, String)?
) -> [MofuIssue] {
    if let min, value < MofuBigInteger(unchecked: min.0) {
        return [MofuIssue("decimal.minimum", exactLimit: min.1)]
    }
    if let max, value > MofuBigInteger(unchecked: max.0) {
        return [MofuIssue("decimal.maximum", exactLimit: max.1)]
    }
    return []
}
// @end
