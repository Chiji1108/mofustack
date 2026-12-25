public import Foundation

/// Read generated models and arrays of models with exact Unicode key matching.
public enum MofuJSON {
    static let stored = CodingUserInfoKey(rawValue: "@mofustack/schema/3/output")!

    /// Read input from outside. Missing keys get their defaults.
    public static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        try read(type, from: data, restoring: false)
    }

    /// Read data that you wrote before. Keys with defaults have to be there.
    public static func restore<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        try read(type, from: data, restoring: true)
    }

    // JSONDecoder builds a Swift Dictionary before a model can inspect its keys. Swift equality
    // folds e.g. K and K. Protect non-ASCII names and the escape prefix before they can collide.
    private static func read<T: Decodable>(_ type: T.Type, from data: Data, restoring: Bool) throws -> T {
        let decoder = JSONDecoder()
        decoder.userInfo[stored] = restoring
        decoder.keyDecodingStrategy = .custom { path in
            guard let key = path.last else { return Name("") }
            let name = key.stringValue
            if name.utf8.allSatisfy({ $0 < 128 }) && !name.hasPrefix("#") { return key }
            return Name("#" + Data(name.utf8).base64EncodedString())
        }
        return try decoder.decode(type, from: data)
    }
}

struct Name: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(_ name: String) { stringValue = name }
    init(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { return nil }

    var original: String? {
        guard stringValue.hasPrefix("#"),
              let data = Data(base64Encoded: String(stringValue.dropFirst())) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}

// A single JSON tree preserves key presence and lets validation report every issue.
enum JSONValue: Decodable {
    case object([String: Self], [String]), array([Self]), text(String), number(Double), bool(Bool), null

    init(from decoder: any Decoder) throws {
        let input = try decoder.singleValueContainer()
        if input.decodeNil() { self = .null }
        else if let value = try? input.decode(Bool.self) { self = .bool(value) }
        else if let value = try? input.decode(String.self) { self = .text(value) }
        else if let value = try? input.decode(Double.self) { self = .number(value) }
        else if let value = try? input.decode([Self].self) { self = .array(value) }
        else if decoder.userInfo[MofuJSON.stored] != nil {
            let object = try decoder.container(keyedBy: Name.self)
            var fields: [String: Self] = [:]
            var extra: [String] = []
            for key in object.allKeys {
                // Portable model fields are ASCII identifiers. Escaped names are always unknown.
                if let name = key.original { extra.append(name) }
                else { fields[key.stringValue] = try object.decode(Self.self, forKey: key) }
            }
            self = .object(fields, extra)
        } else {
            self = .object(try input.decode([String: Self].self), [])
        }
    }
}

/// One place in a JSON document. A missing key has no value.
struct Input {
    let raw: JSONValue?
    /// Saved data has to be complete, so defaults stay out of it.
    let restoring: Bool
    /// The key that tells the cases of an enum apart.
    var tag: String?

    func inside(_ raw: JSONValue?) -> Self { Self(raw: raw, restoring: restoring) }

    /// Report a value of the wrong kind. Missing and null have codes of their own.
    func mismatch<T>(_ code: String, _ issues: inout [MofuIssue]) -> T? {
        let code = switch raw {
        case nil: "required"
        case .null: "not_nullable"
        default: code
        }
        issues.append(MofuIssue(code))
        return nil
    }

    func text(_ issues: inout [MofuIssue]) -> String? {
        guard case .text(let value) = raw else { return mismatch("type.text", &issues) }
        return value
    }

    func object(_ issues: inout [MofuIssue]) -> JSONObject? {
        guard case .object(let fields, let extra) = raw else { return mismatch("type.object", &issues) }
        return JSONObject(fields: fields, extra: extra)
    }
}

struct JSONObject {
    let fields: [String: JSONValue]
    let extra: [String]

    // Swift String equality considers U+212A and K equivalent. JSON names use exact scalars.
    subscript(name: String) -> JSONValue? {
        guard let index = fields.index(forKey: name) else { return nil }
        let (key, value) = fields[index]
        return key.utf8.elementsEqual(name.utf8) ? value : nil
    }

    /// Report the keys that the schema does not have, in the order of UTF-16 like the other platforms.
    func rejectUnknown(_ known: Set<String>, _ issues: inout [MofuIssue]) {
        let unknown = extra + fields.keys.filter { !known.contains($0) || !$0.utf8.allSatisfy { $0 < 128 } }
        for key in unknown.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }) {
            issues.append(MofuIssue("unknown_key", path: [.key(key)]))
        }
    }
}

/// Reads the fields of one struct.
@_spi(Codegen) public struct MofuReader {
    private let input: Input
    private let fields: JSONObject
    private var known: Set<String> = []
    private var issues: [MofuIssue] = []
    /// Broken comparisons come after everything about single fields.
    private var related: [MofuIssue] = []

    init(_ input: Input, _ fields: JSONObject) {
        self.input = input
        self.fields = fields
        if let tag = input.tag { known.insert(tag) }
    }

    /// Read a field. `nil` means that it broke a rule.
    public mutating func read<T>(_ property: MofuProperty<T>) -> T? {
        known.insert(property.name)
        let start = issues.count
        defer { issues.nest(from: start, under: .key(property.name)) }
        return property.rule.read(input.inside(fields[property.name]), &issues)
    }

    /// Read a field with a default. Saved data gets no defaults.
    public mutating func read<T>(_ property: MofuProperty<T>, default fallback: T) -> T? {
        if input.restoring || fields[property.name] != nil { return read(property) }
        known.insert(property.name)
        return fallback
    }

    /// Compare fields that were read successfully.
    public mutating func compare<A, B>(
        _ left: MofuProperty<A>, _ a: A?, _ op: MofuOperator, _ right: MofuProperty<B>, _ b: B?
    ) {
        if let issue = op.violation(left, a, right, b) { related.append(issue) }
    }

    func finish(_ issues: inout [MofuIssue]) {
        issues += self.issues
        fields.rejectUnknown(known, &issues)
        issues += related
    }
}

/// The fields beside the tag of an enum.
@_spi(Codegen) public struct MofuPayload {
    let input: Input
    let fields: JSONObject
    let tag: String
    var issues: [MofuIssue] = []

    public mutating func object<Model: MofuObject>(_ type: Model.Type = Model.self) -> Model? {
        var input = input
        input.tag = tag
        return ObjectRule<Model>().read(input, &issues)
    }

    /// A case without fields.
    public mutating func empty<T>(_ value: T) -> T {
        fields.rejectUnknown([tag], &issues)
        return value
    }
}

/// Writes the fields of one struct, up to the first error.
struct Writer: MofuVisitor {
    var out: KeyedEncodingContainer<Name>
    var failure: (any Error)?

    mutating func add<T>(_ property: MofuProperty<T>, _ value: T, _: T) {
        guard failure == nil, !property.rule.isAbsent(value) else { return }
        do { try out.encode(Written(rule: property.rule, value: value), forKey: Name(property.name)) }
        catch { failure = error }
    }
}

struct Written<T: Sendable>: Encodable {
    let rule: MofuRule<T>
    let value: T
    func encode(to encoder: any Encoder) throws { try rule.write(value, to: encoder) }
}

extension MofuGenerated where Self: Decodable {
    public init(from decoder: any Decoder) throws { self = try decode(Self.mofuRule, from: decoder) }
}

extension MofuGenerated where Self: Encodable {
    /// Check the whole value once, then write it.
    public func encode(to encoder: any Encoder) throws { try MofuSchema.encode(self, Self.mofuRule, to: encoder) }
}

// The standard library also codes every RawRepresentable type. These are closer matches for the compiler.
extension MofuEnum where Self: Decodable {
    public init(from decoder: any Decoder) throws { self = try decode(Self.mofuRule, from: decoder) }
}

extension MofuEnum where Self: Encodable {
    public func encode(to encoder: any Encoder) throws { try MofuSchema.encode(self, Self.mofuRule, to: encoder) }
}

private func decode<Value>(_ rule: MofuRule<Value>, from decoder: any Decoder) throws -> Value {
    let input = Input(raw: try JSONValue(from: decoder),
                      restoring: decoder.userInfo[MofuJSON.stored] as? Bool == true)
    var issues: [MofuIssue] = []
    let value = rule.read(input, &issues)
    if issues.isEmpty, let value { return value }
    for key in decoder.codingPath.reversed() {
        issues.nest(from: 0, under: key.intValue.map(MofuPathPart.index) ?? .key(key.stringValue))
    }
    throw MofuValidationError(issues: issues)
}

private func encode<Value>(_ value: Value, _ rule: MofuRule<Value>, to encoder: any Encoder) throws {
    var issues: [MofuIssue] = []
    rule.check(value, &issues)
    guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
    try rule.write(value, to: encoder)
}
