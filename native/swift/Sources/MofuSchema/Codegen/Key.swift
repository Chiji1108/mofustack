import Foundation

/// What equality, ordering and comparisons see of a value.
enum Key {
    /// No such key, or a value that already broke a rule.
    case missing
    case null
    case integer(Int64)
    case unsigned(UInt64)
    case number(Double)
    /// Canonical base-10 digits. Decimals use their coefficients.
    case digits(MofuBigInteger)
    case instant(MofuInstant)
    case bytes(Data)
    /// Text in the order of its code points, in a spelling that differs only if the meaning does.
    case text(String)
    /// Lists and models have no order.
    case opaque

    private var rank: Int {
        switch self {
        case .missing: 0
        case .null: 1
        default: 2
        }
    }

    /// Whether there is a value to compare.
    var isPresent: Bool { rank == 2 }

    /// Negative if this value comes first, and 0 if both mean the same.
    func order(_ other: Self) -> Int {
        func compare<T: Comparable>(_ a: T, _ b: T) -> Int { a < b ? -1 : a == b ? 0 : 1 }
        func bytes(_ a: some Collection<UInt8>, _ b: some Collection<UInt8>) -> Int {
            a.elementsEqual(b) ? 0 : a.lexicographicallyPrecedes(b) ? -1 : 1
        }
        return switch (self, other) {
        case let (.integer(a), .integer(b)): compare(a, b)
        case let (.unsigned(a), .unsigned(b)): compare(a, b)
        case let (.number(a), .number(b)): compare(a, b)
        case let (.digits(a), .digits(b)): compare(a, b)
        case let (.instant(a), .instant(b)): compare(a, b)
        case let (.bytes(a), .bytes(b)): bytes(a, b)
        case let (.text(a), .text(b)): bytes(a.utf8, b.utf8)
        default: compare(rank, other.rank)
        }
    }
}

/// A comparison operator from the schema.
@_spi(Codegen) public enum MofuOperator: String, Sendable {
    case lt, lte, gt, gte, eq, ne

    private func holds(_ order: Int) -> Bool {
        switch self {
        case .lt: order < 0
        case .lte: order <= 0
        case .gt: order > 0
        case .gte: order >= 0
        case .eq: order == 0
        case .ne: order != 0
        }
    }

    /// The issue for a broken comparison such as `endsOn >= startsOn`. A field without a value is never compared.
    func violation<A, B>(_ left: MofuProperty<A>, _ a: A?, _ right: MofuProperty<B>, _ b: B?) -> MofuIssue? {
        guard let a, let b else { return nil }
        let x = left.rule.key(a), y = right.rule.key(b)
        guard x.isPresent, y.isPresent, !holds(x.order(y)) else { return nil }
        return MofuIssue("compare." + rawValue, path: [.key(left.name)], other: right.name)
    }
}
