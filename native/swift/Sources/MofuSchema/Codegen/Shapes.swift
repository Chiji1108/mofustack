/// Runs over the fields of a struct, or over the fields of two at the same time.
@_spi(Codegen) public protocol MofuVisitor {
    mutating func add<T>(_ property: MofuProperty<T>, _ value: T, _ other: T)
}

/// Gathers the issues of one struct or form.
@_spi(Codegen) public struct MofuCollector: MofuVisitor {
    private var issues: [MofuIssue] = []
    /// Broken comparisons come after everything about single fields.
    private var related: [MofuIssue] = []

    public mutating func add<T>(_ property: MofuProperty<T>, _ value: T, _: T) { check(property, value) }

    /// Check a field that a form stores as it is.
    public mutating func check<T>(_ property: MofuProperty<T>, _ value: T) {
        property.check(value, &issues)
    }

    /// Check a field that a form stores as text.
    public mutating func read<T>(_ control: MofuControl<T>, _ text: String) -> T? {
        control.read(text, &issues)
    }

    /// Report a broken comparison, unless one of the fields is already wrong by itself.
    public mutating func compare<A, B>(
        _ left: MofuProperty<A>, _ a: A?, _ op: MofuOperator, _ right: MofuProperty<B>, _ b: B?
    ) {
        guard let issue = op.violation(left, a, right, b) else { return }
        if !issues.contains(where: { $0.concerns(left.name) || $0.concerns(right.name) }) { related.append(issue) }
    }

    func finish(_ issues: inout [MofuIssue]) {
        issues += self.issues
        issues += related
    }
}

struct Changes: MofuVisitor {
    var names: [String] = []

    mutating func add<T>(_ property: MofuProperty<T>, _ value: T, _ other: T) {
        if !property.sameValue(value, other) { names.append(property.name) }
    }
}

/// Receives the case that a tagged enum holds.
@_spi(Codegen) public protocol MofuCaseVisitor {
    mutating func object<Model: MofuObject>(_ name: String, _ value: Model, _ other: Model)
    mutating func empty(_ name: String)
}

struct CaseIssues: MofuCaseVisitor {
    var issues: [MofuIssue]
    mutating func object<Model: MofuObject>(_: String, _ value: Model, _: Model) {
        ObjectRule().check(value, &issues)
    }
    mutating func empty(_: String) {}
}

/// Whether two values hold the same case with the same meaning.
struct SameCase: MofuCaseVisitor {
    var same = false
    mutating func object<Model: MofuObject>(_: String, _ value: Model, _ other: Model) {
        same = value.sameValue(as: other)
    }
    mutating func empty(_: String) { same = true }
}

/// Writes the tag, then the fields beside it.
struct CaseWriter: MofuCaseVisitor {
    let tag: String
    let encoder: any Encoder
    var failure: (any Error)?

    private mutating func write(_ name: String, _ payload: (any Encoder) throws -> Void) {
        do {
            var out = encoder.container(keyedBy: Name.self)
            try out.encode(name, forKey: Name(tag))
            try payload(encoder)
        } catch { failure = error }
    }

    mutating func object<Model: MofuObject>(_ name: String, _ value: Model, _: Model) {
        write(name) { try ObjectRule().write(value, to: $0) }
    }
    mutating func empty(_ name: String) { write(name) { _ in } }
}

final class ObjectRule<Model: MofuObject>: MofuRule<Model>, @unchecked Sendable {
    override func check(_ value: Model, _ issues: inout [MofuIssue]) {
        var fields = MofuCollector()
        value.mofuVisit(value, &fields)
        value.mofuRelate(&fields)
        fields.finish(&issues)
    }

    override func same(_ a: Model, _ b: Model) -> Bool { a.sameValue(as: b) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Model? {
        guard let object = input.object(&issues) else { return nil }
        var fields = MofuReader(input, object)
        let value = Model.mofuRead(&fields)
        fields.finish(&issues)
        return value
    }

    override func write(_ value: Model, to encoder: any Encoder) throws {
        var writer = Writer(out: encoder.container(keyedBy: Name.self))
        value.mofuVisit(value, &writer)
        if let failure = writer.failure { throw failure }
    }
}

final class VariantRule<Model: MofuVariant>: MofuRule<Model>, @unchecked Sendable {
    override func check(_ value: Model, _ issues: inout [MofuIssue]) {
        var visitor = CaseIssues(issues: [])
        value.mofuVisit(value, &visitor)
        issues += visitor.issues
    }

    override func same(_ a: Model, _ b: Model) -> Bool { a.sameValue(as: b) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Model? {
        guard let object = input.object(&issues) else { return nil }
        let tag = Model.mofuTag
        let start = issues.count
        guard let text = input.inside(object[tag]).text(&issues) else {
            issues.nest(from: start, under: .key(tag))
            return nil
        }
        guard let name = Model.mofuCases.first(where: { $0.utf8.elementsEqual(text.utf8) }) else {
            issues.append(MofuIssue("variant.tag", path: [.key(tag)], expected: Model.mofuCases.joined(separator: ", ")))
            return nil
        }
        var payload = MofuPayload(input: input, fields: object, tag: tag)
        let value = Model.mofuRead(name, &payload)
        issues += payload.issues
        return value
    }

    override func write(_ value: Model, to encoder: any Encoder) throws {
        var writer = CaseWriter(tag: Model.mofuTag, encoder: encoder)
        value.mofuVisit(value, &writer)
        if let failure = writer.failure { throw failure }
    }
}

final class EnumRule<Model: MofuEnum>: MofuRule<Model>, @unchecked Sendable {
    override func key(_ value: Model) -> Key { .text(value.rawValue) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Model? {
        guard let text = input.text(&issues) else { return nil }
        guard let value = Model(rawValue: text), value.rawValue.utf8.elementsEqual(text.utf8) else {
            let names = Model.allCases.map(\.rawValue)
            issues.append(MofuIssue("enum.value", expected: names.joined(separator: ", ")))
            return nil
        }
        return value
    }

    override func write(_ value: Model, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value.rawValue)
    }
}

final class BrandRule<Model: MofuBrand>: MofuRule<Model>, @unchecked Sendable {
    let text = Model.mofuText

    override func key(_ value: Model) -> Key { text.key(value.rawValue) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Model? {
        text.read(input, &issues).map { Model(mofuChecked: text.canonical($0)) }
    }

    override func write(_ value: Model, to encoder: any Encoder) throws {
        try text.write(value.rawValue, to: encoder)
    }
}

/// Moves values between a patch and the saved value, one field at a time.
@_spi(Codegen) public struct MofuChanges {
    /// The fields that a new patch takes from the saved value. A patch that already exists changes the saved value.
    private let taking: [String]?
    private var problems: [String: String] = [:]

    init(taking names: [String]? = nil) {
        taking = names
        for name in names ?? [] { problems[name] = "patch.excluded" }
    }

    func finish() -> [MofuIssue] {
        (taking ?? []).compactMap { name in problems[name].map { MofuIssue($0, path: [.key(name)]) } }
    }

    private mutating func takes(_ name: String, unset: Bool = false) -> Bool {
        guard problems[name] != nil else { return false }
        problems[name] = unset ? "patch.unset" : nil
        return !unset
    }

    /// A required field.
    public mutating func add<T>(_ name: String, _ change: inout T?, _ saved: inout T) {
        if taking == nil { if let change { saved = change } }
        else if takes(name) { change = saved }
    }

    /// An optional field. The patch cannot tell "leave it" from "remove it".
    public mutating func add<T>(_ name: String, _ change: inout T?, _ saved: inout T?) {
        if taking == nil { if change != nil { saved = change } }
        else if takes(name, unset: saved == nil) { change = saved }
    }

    /// A nullable field.
    public mutating func add<T>(_ name: String, _ change: inout MofuField<T>, _ saved: inout T) {
        if taking == nil { if case let .value(value) = change { saved = value } }
        else if takes(name) { change = .value(saved) }
    }

    /// A field that is optional and nullable.
    public mutating func add<T>(_ name: String, _ change: inout MofuField<T>, _ saved: inout MofuField<T>) {
        if taking == nil { if case .value = change { saved = change } }
        else if takes(name, unset: saved == .missing) { change = saved }
    }
}
