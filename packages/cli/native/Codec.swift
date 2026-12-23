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

extension MofuProperty {
    fileprivate func read(_ fields: MofuObject) -> T? {
        rule.read(fields[name])
    }

    fileprivate func read(_ fields: MofuObject, default fallback: T) -> T? {
        let input = fields[name]
        return input.raw == nil && !input.restoring ? .some(fallback) : rule.read(input)
    }
}

// JSONDecoder builds a Swift Dictionary before a model can inspect its keys. Swift equality
// folds e.g. K and K. Protect non-ASCII names and the escape prefix before they can collide.
fileprivate struct MofuJSONKey: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { return nil }

    var original: String? {
        guard stringValue.hasPrefix("#"), let data = Data(base64Encoded: String(stringValue.dropFirst())) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}

/// Read generated Mofu models and arrays of models with exact Unicode key matching.
public enum MofuJSON {
    fileprivate static let stored = CodingUserInfoKey(rawValue: "@mofustack/schema/3/output")!

    public static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        try read(type, from: data, restoring: false)
    }

    /// Require every previously materialized default.
    public static func restore<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        try read(type, from: data, restoring: true)
    }

    private static func read<T: Decodable>(_ type: T.Type, from data: Data, restoring: Bool) throws -> T {
        let decoder = JSONDecoder()
        decoder.userInfo[stored] = restoring
        decoder.keyDecodingStrategy = .custom { path in
            guard let key = path.last else { return MofuJSONKey(stringValue: "") }
            let name = key.stringValue
            if name.utf8.allSatisfy({ $0 < 128 }) && !name.hasPrefix("#") { return key }
            return MofuJSONKey(stringValue: "#" + Data(name.utf8).base64EncodedString())
        }
        return try decoder.decode(type, from: data)
    }
}

// A single JSON tree preserves key presence and lets validation report every issue.
fileprivate enum MofuJSONValue: Decodable {
    case object([String: Self], [String]), array([Self]), text(String), number(Double), bool(Bool), null

    init(from decoder: any Decoder) throws {
        let input = try decoder.singleValueContainer()
        if input.decodeNil() { self = .null }
        else if let value = try? input.decode(Bool.self) { self = .bool(value) }
        else if let value = try? input.decode(String.self) { self = .text(value) }
        else if let value = try? input.decode(Double.self) { self = .number(value) }
        else if let value = try? input.decode([Self].self) { self = .array(value) }
        else if decoder.userInfo[MofuJSON.stored] != nil {
            let object = try decoder.container(keyedBy: MofuJSONKey.self)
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

fileprivate struct MofuInput {
    let raw: MofuJSONValue?
    let path: [MofuPathPart]
    let report: (MofuIssue) -> Void
    let restoring: Bool
    var discriminator: String?

    static func decode<T>(_ decoder: any Decoder, _ read: (Self) -> T?) throws -> T {
        let restoring = decoder.userInfo[MofuJSON.stored] as? Bool == true
        let path = decoder.codingPath.map { key in
            key.intValue.map(MofuPathPart.index) ?? MofuPathPart.key(key.stringValue)
        }
        var issues: [MofuIssue] = []
        let input = Self(raw: try MofuJSONValue(from: decoder), path: path, report: { issues.append($0) }, restoring: restoring)
        guard let result = read(input), issues.isEmpty else {
            throw MofuValidationError(issues: issues)
        }
        return result
    }

    func issue(_ code: String, expected: String? = nil) {
        report(MofuIssue(code, path: path, expected: expected))
    }

    private func mismatch<T>(_ code: String) -> T? {
        switch raw {
        case nil: issue("required")
        case .null: issue("not_nullable")
        default: issue(code)
        }
        return nil
    }

    // The outer optional indicates success. The inner optional belongs to the model.
    func optional<T>(_ read: (Self) -> T?) -> T?? {
        if raw == nil { return .some(nil) }
        return read(self).map { .some($0) }
    }

    func nullable<T>(_ read: (Self) -> T?) -> T?? {
        if case .null = raw { return .some(nil) }
        return read(self).map { .some($0) }
    }

    func presence<T>(_ read: (Self) -> T?) -> MofuField<T>? {
        if raw == nil { return .missing }
        return read(self).map { .value($0) }
    }

    func append(_ issues: [MofuIssue]) {
        for issue in issues {
            report(MofuIssue(issue.code, path: path + issue.path, limit: issue.limit, exactLimit: issue.exactLimit, other: issue.other, expected: issue.expected))
        }
    }

    func checked<T>(_ value: T?, _ check: (T) -> [MofuIssue]) -> T? {
        guard let value else { return nil }
        let issues = check(value)
        if issues.isEmpty { return value }
        append(issues)
        return nil
    }

    func enumeration<T: RawRepresentable & CaseIterable>(_ type: T.Type) -> T? where T.RawValue == String {
        guard let s = text() else { return nil }
        guard let value = type.init(rawValue: s), value.rawValue.utf8.elementsEqual(s.utf8) else {
            issue("enum.value", expected: type.allCases.map(\.rawValue).joined(separator: ", "))
            return nil
        }
        return value
    }

    func object() -> MofuObject? {
        guard case .object(let value, let extra) = raw else { return mismatch("type.object") }
        return MofuObject(fields: value, extra: extra, parent: self)
    }

    func text() -> String? {
        guard case .text(let value) = raw else { return mismatch("type.text") }
        return value
    }

    func integer() -> Int64? {
        guard case .number(let value) = raw, value.rounded(.towardZero) == value else {
            return mismatch("type.integer")
        }
        guard let n = Int64(exactly: value) else { issue("integer.unsafe"); return nil }
        return n
    }

    func number() -> Double? {
        guard case .number(let value) = raw else { return mismatch("type.number") }
        return value == 0 ? 0 : value
    }

    func boolean() -> Bool? {
        guard case .bool(let value) = raw else { return mismatch("type.boolean") }
        return value
    }

    func array<T>(_ size: (Int) -> [MofuIssue], _ read: (Self) -> T?) -> [T]? {
        guard case .array(let values) = raw else { return mismatch("type.array") }
        append(size(values.count))
        return values.enumerated().compactMap { index, value in
            read(Self(raw: value, path: path + [.index(index)], report: report, restoring: restoring))
        }
    }
}

fileprivate struct MofuObject {
    let fields: [String: MofuJSONValue]
    let extra: [String]
    let parent: MofuInput

    subscript(key: String) -> MofuInput {
        // Swift String equality considers U+212A and K equivalent. JSON names use exact scalars.
        let value = fields.index(forKey: key).flatMap { index -> MofuJSONValue? in
            let pair = fields[index]
            return pair.key.utf8.elementsEqual(key.utf8) ? pair.value : nil
        }
        return MofuInput(raw: value, path: parent.path + [.key(key)], report: parent.report, restoring: parent.restoring)
    }

    // Reuse the decoded object. Only this level recognizes the tag consumed by the variant.
    func payload(tag: String) -> MofuInput {
        MofuInput(raw: parent.raw, path: parent.path, report: parent.report, restoring: parent.restoring, discriminator: tag)
    }

    func checkKeys(_ known: Set<String>) {
        let unknown = extra + fields.keys.filter { key in
            (key != parent.discriminator && !known.contains(key)) || !key.utf8.allSatisfy { $0 < 128 }
        }
        for key in unknown.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }) {
            self[key].issue("unknown_key")
        }
    }
}
