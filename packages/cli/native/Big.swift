/// Arbitrary-precision integer. Ordering is numeric even when the digit counts differ.
public struct MofuBigInteger: Hashable, Comparable, Sendable, CustomStringConvertible {
    public let description: String

    public init(_ text: String) throws(MofuValidationError) {
        guard mofuIntegerLiteral(text) else { throw mofuError("integer.syntax") }
        description = text
    }

    fileprivate init(unchecked: String) { description = unchecked }

    public static func < (a: Self, b: Self) -> Bool {
        let x = a.description.utf8, y = b.description.utf8
        let negative = x.first == 45
        if negative != (y.first == 45) { return negative }
        if x.count != y.count { return negative ? x.count > y.count : x.count < y.count }
        return negative ? y.lexicographicallyPrecedes(x) : x.lexicographicallyPrecedes(y)
    }
}
