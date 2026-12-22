/// Exact decimal with __P__ total and __S__ fractional digits.
public struct __TYPE__: Hashable, Comparable, Sendable, CustomStringConvertible {
    public let unscaled: MofuBigInteger
    public var description: String { mofuScaled(unscaled, scale: __S__) }

    public init(_ text: String) throws(MofuValidationError) {
        unscaled = try mofuDecimal(text, precision: __P__, scale: __S__)
    }

    public static func rounded(_ text: String, _ mode: MofuRounding) throws(MofuValidationError) -> Self {
        try Self(unscaled: mofuDecimal(text, precision: __P__, scale: __S__, rounding: mode))
    }

    // @if decimalDefault
    fileprivate init(coefficient: String) { unscaled = MofuBigInteger(unchecked: coefficient) }

    // @end
    public init(unscaled: MofuBigInteger) throws(MofuValidationError) {
        guard unscaled.description.utf8.drop(while: { $0 == 45 }).count <= __P__ else {
            throw mofuError("decimal.precision", limit: __P__ - __S__)
        }
        self.unscaled = unscaled
    }

    public static func < (a: Self, b: Self) -> Bool { a.unscaled < b.unscaled }
}
