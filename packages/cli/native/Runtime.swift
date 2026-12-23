import Foundation

// @models

// MARK: - Shared validation

/// Only a nullable key that can also be omitted needs a third state.
public enum MofuField<T: Sendable & Hashable>: Sendable, Hashable {
    case missing
    case value(T)

    fileprivate var supplied: T? {
        if case let .value(item) = self { return item }
        return nil
    }
}

public enum MofuPathPart: Sendable, Hashable {
    case key(String)
    case index(Int)
}

public enum MofuLocale: Sendable { case en, ja }

public struct MofuIssue: Sendable, Hashable {
    public let path: [MofuPathPart]
    public let code: String
    public let limit: Double?
    public let exactLimit: String?
    public let other: String?
    public let expected: String?

    public init(_ code: String, path: [MofuPathPart] = [], limit: Double? = nil, exactLimit: String? = nil, other: String? = nil, expected: String? = nil) {
        self.code = code
        self.path = path
        self.limit = limit
        self.exactLimit = exactLimit
        self.other = other
        self.expected = expected
    }

    fileprivate func at(_ part: MofuPathPart) -> Self {
        Self(code, path: [part] + path, limit: limit, exactLimit: exactLimit, other: other, expected: expected)
    }

    public func message(_ locale: MofuLocale = .en, template: String? = nil) -> String {
        let pattern = switch code {
        // @messages
        default: code
        }
        let amount = exactLimit ?? limit.map { value in
            Int64(exactly: value).map(String.init) ?? String(value)
        } ?? ""
        return (template ?? pattern)
            .replacingOccurrences(of: "{limit}", with: amount)
            .replacingOccurrences(of: "{other}", with: other ?? "")
            .replacingOccurrences(of: "{expected}", with: expected ?? "")
    }
}

public struct MofuValidationError: Error, CustomStringConvertible {
    public let issues: [MofuIssue]
    public init(issues: [MofuIssue]) { self.issues = issues }

    public var description: String {
        issues.map { issue in
            let path = issue.path.map { part in
                switch part {
                case .key(let key): ".\(key)"
                case .index(let i): "[\(i)]"
                }
            }.joined()
            return "$\(path) [\(issue.code)] \(issue.message())"
        }.joined(separator: "\n")
    }
}

// @if conversions
fileprivate func mofuError(_ code: String, limit: Int? = nil) -> MofuValidationError {
    MofuValidationError(issues: [MofuIssue(code, limit: limit.map(Double.init))])
}

// @end
public protocol MofuValidatable: Sendable, Hashable {
    func validate() -> [MofuIssue]
}

extension MofuValidatable {
    /// Apply application-only checks after the portable checks pass. Validate again after editing.
    public func validated(_ extra: (Self) -> [MofuIssue] = { _ in [] }) throws(MofuValidationError) -> Self {
        let standard = validate()
        let issues = standard.isEmpty ? extra(self) : standard
        guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
        return self
    }
}

public struct MofuProperty<T: Sendable>: Sendable {
    public let name: String
    fileprivate let rule: MofuRule<T>

    private let same: @Sendable (T, T) -> Bool

    fileprivate init(
        _ name: String, _ rule: MofuRule<T>, same: @escaping @Sendable (T, T) -> Bool = { $0 == $1 }
    ) where T: Equatable {
        self.name = name
        self.rule = rule
        self.same = same
    }

    public func sameValue(_ a: T, _ b: T) -> Bool { same(a, b) }

    public func validate(_ value: T) -> [MofuIssue] {
        rule.check(value).map { $0.at(.key(name)) }
    }

    // @if comparisons
    fileprivate func checked(_ value: T, into issues: inout [MofuIssue]) -> T? {
        let errors = validate(value)
        issues += errors
        return errors.isEmpty ? value : nil
    }

    // @end
    public func issue(_ code: String) -> MofuIssue { MofuIssue(code, path: [.key(name)]) }

    public func issues(in issues: [MofuIssue]) -> [MofuIssue] {
        issues.filter { $0.path.first == .key(name) }
    }
}

// @if orderOptional
fileprivate func mofuLessOptional<T>(_ a: T?, _ b: T?, by less: (T, T) -> Bool) -> Bool {
    switch (a, b) {
    case (.none, .some): true
    case let (.some(x), .some(y)): less(x, y)
    default: false
    }
}

// @end
// @if sameOptional
fileprivate func mofuSameOptional<T>(_ a: T?, _ b: T?, by same: (T, T) -> Bool) -> Bool {
    switch (a, b) {
    case (.none, .none): true
    case let (.some(x), .some(y)): same(x, y)
    default: false
    }
}

// @end
// @if sameField
fileprivate func mofuSameField<T>(_ a: MofuField<T>, _ b: MofuField<T>, by same: (T, T) -> Bool) -> Bool {
    switch (a, b) {
    case (.missing, .missing): true
    case let (.value(x), .value(y)): same(x, y)
    default: false
    }
}

// @end
// @if sameList
fileprivate func mofuSameList<T>(_ a: [T], _ b: [T], by same: (T, T) -> Bool) -> Bool {
    a.elementsEqual(b, by: same)
}

// @end
fileprivate func mofuBounds(_ n: Double, _ min: Double?, _ max: Double?, _ low: String, _ high: String) -> [MofuIssue] {
    if let min, n < min { return [MofuIssue(low, limit: min)] }
    if let max, n > max { return [MofuIssue(high, limit: max)] }
    return []
}

// The same rule checks typed edits and decoded input. Paths are built only on failure.
fileprivate struct MofuRule<T: Sendable>: Sendable {
    let check: @Sendable (T) -> [MofuIssue]
    // @if json
    let read: @Sendable (MofuInput) -> T?
    // @end

    func optional() -> MofuRule<T?> {
        let check: @Sendable (T?) -> [MofuIssue] = { $0.map(self.check) ?? [] }
        // @if json
        return MofuRule<T?>(check: check, read: { $0.optional(self.read) })
        // @else
        return MofuRule<T?>(check: check)
        // @end
    }

    func nullable() -> MofuRule<T?> {
        // @if json
        return MofuRule<T?>(check: optional().check, read: { $0.nullable(self.read) })
        // @else
        return optional()
        // @end
    }

    func presence() -> MofuRule<MofuField<T>> where T: Hashable {
        let check: @Sendable (MofuField<T>) -> [MofuIssue] = { $0.supplied.map(self.check) ?? [] }
        // @if json
        return MofuRule<MofuField<T>>(check: check, read: { $0.presence(self.read) })
        // @else
        return MofuRule<MofuField<T>>(check: check)
        // @end
    }

    func array(min: Double? = nil, max: Double? = nil) -> MofuRule<[T]> {
        let size: @Sendable (Int) -> [MofuIssue] = {
            mofuBounds(Double($0), min, max, "array.minItems", "array.maxItems")
        }
        let check: @Sendable ([T]) -> [MofuIssue] = { items in
            var issues = size(items.count)
            for (index, item) in items.enumerated() {
                for issue in self.check(item) { issues.append(issue.at(.index(index))) }
            }
            return issues
        }
        // @if json
        return MofuRule<[T]>(check: check, read: { $0.array(size, self.read) })
        // @else
        return MofuRule<[T]>(check: check)
        // @end
    }
}

fileprivate enum MofuRules {
    // @if textTests
    static func text(
        min: Double? = nil, max: Double? = nil, format: String? = nil,
        test: (@Sendable (String) -> MofuIssue?)? = nil
    ) -> MofuRule<String> {
    // @else
    static func text(min: Double? = nil, max: Double? = nil, format: String? = nil) -> MofuRule<String> {
    // @end
        let check: @Sendable (String) -> [MofuIssue] = { value in
            if min != nil || max != nil {
                let n = Double(value.unicodeScalars.count)
                let issues = mofuBounds(n, min, max, "text.minLength", "text.maxLength")
                if !issues.isEmpty { return issues }
            }
            // @if formats
            if let format, !MofuFormats.accepts(format, value) { return [MofuIssue("format." + format)] }
            // @end
            // @if textTests
            if let issue = test?(value) { return [issue] }
            // @end
            return []
        }
        // @if json
        return MofuRule(check: check, read: { $0.checked($0.text(), check) })
        // @else
        return MofuRule(check: check)
        // @end
    }

    static func integer(min: Double? = nil, max: Double? = nil) -> MofuRule<Int64> {
        let check: @Sendable (Int64) -> [MofuIssue] = { value in
            guard value.magnitude <= 9_007_199_254_740_991 else { return [MofuIssue("integer.unsafe")] }
            return mofuBounds(Double(value), min, max, "integer.minimum", "integer.maximum")
        }
        // @if json
        return MofuRule(check: check, read: { $0.checked($0.integer(), check) })
        // @else
        return MofuRule(check: check)
        // @end
    }

    static func number(min: Double? = nil, max: Double? = nil) -> MofuRule<Double> {
        let check: @Sendable (Double) -> [MofuIssue] = { value in
            guard value.isFinite else { return [MofuIssue("type.number")] }
            return mofuBounds(value, min, max, "number.minimum", "number.maximum")
        }
        // @if json
        return MofuRule(check: check, read: { $0.checked($0.number(), check) })
        // @else
        return MofuRule(check: check)
        // @end
    }

    static func boolean() -> MofuRule<Bool> {
        // @if json
        MofuRule(check: { _ in [] }, read: { $0.boolean() })
        // @else
        MofuRule(check: { _ in [] })
        // @end
    }

    static func enumeration<T: RawRepresentable & CaseIterable & Sendable>(_ type: T.Type) -> MofuRule<T> where T.RawValue == String {
        // @if json
        MofuRule(check: { _ in [] }, read: { $0.enumeration(type) })
        // @else
        MofuRule(check: { _ in [] })
        // @end
    }
}
