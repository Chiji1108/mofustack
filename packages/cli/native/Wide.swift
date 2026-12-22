extension MofuRules {
    static func wide<T: FixedWidthInteger & Sendable>(
        _ type: T.Type, range: String, min: T?, max: T?
    ) -> MofuRule<T> {
        exact({ (text: String) throws(MofuValidationError) -> T in
            guard mofuIntegerLiteral(text) else { throw mofuError("integer.syntax") }
            guard let n = T(text, radix: 10) else { throw mofuError(range) }
            return n
        }, check: wideBounds(min, max))
    }

    // @if big
    static func bigInteger(min: MofuBigInteger?, max: MofuBigInteger?) -> MofuRule<MofuBigInteger> {
        exact(MofuBigInteger.init(_:), check: wideBounds(min, max))
    }

    // @end
    private static func wideBounds<T: Comparable & Sendable & CustomStringConvertible>(
        _ min: T?, _ max: T?
    ) -> @Sendable (T) -> [MofuIssue] {
        { value in
            if let min, value < min { return [MofuIssue("wide.minimum", exactLimit: min.description)] }
            if let max, value > max { return [MofuIssue("wide.maximum", exactLimit: max.description)] }
            return []
        }
    }
}
