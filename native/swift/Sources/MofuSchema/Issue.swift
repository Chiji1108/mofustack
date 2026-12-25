import Foundation

/// One step from the root of a value to the place of an issue.
public enum MofuPathPart: Sendable, Hashable {
    case key(String)
    case index(Int)
}

/// The languages with built-in messages.
public enum MofuLocale: Sendable { case en, ja }

/// One rule that a value breaks.
public struct MofuIssue: Sendable, Hashable {
    public internal(set) var path: [MofuPathPart]
    /// A stable code such as `text.minLength`. Your own checks can use any code.
    public let code: String
    public let limit: Double?
    /// A limit that a `Double` cannot hold exactly.
    public let exactLimit: String?
    /// The other field of a comparison.
    public let other: String?
    public let expected: String?

    public init(
        _ code: String, path: [MofuPathPart] = [], limit: Double? = nil, exactLimit: String? = nil,
        other: String? = nil, expected: String? = nil
    ) {
        self.code = code
        self.path = path
        self.limit = limit
        self.exactLimit = exactLimit
        self.other = other
        self.expected = expected
    }

    /// The text for a person. A template can contain `{limit}`, `{other}` and `{expected}`.
    public func message(_ locale: MofuLocale = .en, template: String? = nil) -> String {
        let builtin = Self.builtin(code).map { locale == .ja ? $0.ja : $0.en }
        let amount = exactLimit ?? limit.map { value in
            Int64(exactly: value).map(String.init) ?? String(value)
        }
        return (template ?? builtin ?? code)
            .replacingOccurrences(of: "{limit}", with: amount ?? "")
            .replacingOccurrences(of: "{other}", with: other ?? "")
            .replacingOccurrences(of: "{expected}", with: expected ?? "")
    }

    func concerns(_ name: String) -> Bool { path.first == .key(name) }
}

extension [MofuIssue] {
    /// Move the issues that were added since `start` below another part of the path.
    mutating func nest(from start: Int, under part: @autoclosure () -> MofuPathPart) {
        for i in start..<count { self[i].path.insert(part(), at: 0) }
    }
}

/// Every rule that a value breaks. There is always at least one.
public struct MofuValidationError: Error, CustomStringConvertible {
    public let issues: [MofuIssue]
    public init(issues: [MofuIssue]) { self.issues = issues }

    init(_ code: String, limit: Int? = nil) {
        issues = [MofuIssue(code, limit: limit.map(Double.init))]
    }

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

extension MofuPathPart: Encodable {
    public func encode(to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        switch self {
        case .key(let key): try out.encode(key)
        case .index(let i): try out.encode(i)
        }
    }
}

extension MofuIssue: Encodable {}
