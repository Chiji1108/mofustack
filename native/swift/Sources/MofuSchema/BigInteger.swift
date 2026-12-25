/// An integer of any size. Ordering is numeric even when the digit counts differ.
public struct MofuBigInteger: Hashable, Comparable, Sendable, CustomStringConvertible {
    public let description: String

    /// Read canonical digits such as `-42`, without extra zeros.
    public init(_ text: String) throws(MofuValidationError) {
        guard Self.isCanonical(text) else { throw MofuValidationError("integer.syntax") }
        description = text
    }

    init(unchecked: String) { description = unchecked }

    static func isCanonical(_ text: String) -> Bool {
        if text.utf8.elementsEqual("0".utf8) { return true }
        let digits = text.utf8.dropFirst(text.utf8.first == 45 ? 1 : 0)
        return !digits.isEmpty && digits.first != 48 && digits.allSatisfy { (48...57).contains($0) }
    }

    public static func < (a: Self, b: Self) -> Bool {
        let x = a.description.utf8, y = b.description.utf8
        let negative = x.first == 45
        if negative != (y.first == 45) { return negative }
        if x.count != y.count { return negative ? x.count > y.count : x.count < y.count }
        return negative ? y.lexicographicallyPrecedes(x) : x.lexicographicallyPrecedes(y)
    }
}
