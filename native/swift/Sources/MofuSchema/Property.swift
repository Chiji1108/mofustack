/// A key that can be left out or hold null, which an optional alone cannot tell apart.
public enum MofuField<Value: Sendable & Hashable>: Sendable, Hashable {
    case missing
    case value(Value)

    var supplied: Value? {
        if case let .value(value) = self { return value }
        return nil
    }
}

/// The name and the rules of one field, such as `Event.Fields.title`.
///
/// Use it to check a single input before the whole model exists.
public struct MofuProperty<Value: Sendable>: Sendable {
    /// The field name in the schema and in JSON.
    public let name: String
    let rule: MofuRule<Value>

    @_spi(Codegen) public init(_ name: String, _ rule: MofuRule<Value>) {
        self.name = name
        self.rule = rule
    }

    /// Check a value of this field.
    public func validate(_ value: Value) -> [MofuIssue] {
        var issues: [MofuIssue] = []
        check(value, &issues)
        return issues
    }

    func check(_ value: Value, _ issues: inout [MofuIssue]) {
        let start = issues.count
        rule.check(value, &issues)
        issues.nest(from: start, under: .key(name))
    }

    /// Whether two values mean the same in this field. UUIDs ignore case, and `09:00` is `09:00:00`.
    public func sameValue(_ a: Value, _ b: Value) -> Bool { rule.same(a, b) }

    /// An issue of your own about this field, such as `app.taken`.
    public func issue(_ code: String) -> MofuIssue { MofuIssue(code, path: [.key(name)]) }

    /// The issues about this field and anything inside it.
    public func issues(in issues: [MofuIssue]) -> [MofuIssue] { issues.filter { $0.concerns(name) } }

    /// The order of two valid values.
    @_spi(Codegen) public func precedes(_ a: Value, _ b: Value) -> Bool {
        rule.key(a).order(rule.key(b)) < 0
    }
}

extension MofuProperty where Value: Equatable {
    /// Whether an input holds the same characters. `==` alone ignores how Unicode text is composed.
    @_spi(Codegen) public func sameInput(_ a: Value, _ b: Value) -> Bool { a == b && rule.same(a, b) }
}

/// A form field that holds text while its model holds a number or an instant.
public struct MofuControl<Value: Sendable>: Sendable {
    let property: MofuProperty<Value>

    @_spi(Codegen) public init(_ property: MofuProperty<Value>) { self.property = property }

    /// The field name in the schema and in JSON.
    public var name: String { property.name }

    /// An issue of your own about this field, such as `app.taken`.
    public func issue(_ code: String) -> MofuIssue { property.issue(code) }

    /// The issues about this field.
    public func issues(in issues: [MofuIssue]) -> [MofuIssue] { property.issues(in: issues) }

    /// Check the text without keeping the value.
    public func validate(_ text: String) -> [MofuIssue] {
        var issues: [MofuIssue] = []
        _ = read(text, &issues)
        return issues
    }

    /// Read the text as a value of the model.
    public func parse(_ text: String) throws(MofuValidationError) -> Value {
        var issues: [MofuIssue] = []
        guard let value = read(text, &issues) else { throw MofuValidationError(issues: issues) }
        return value
    }

    func read(_ text: String, _ issues: inout [MofuIssue]) -> Value? {
        let start = issues.count
        defer { issues.nest(from: start, under: .key(name)) }
        do throws(MofuValidationError) { return property.rule.accept(try property.rule.parse(text), &issues) }
        catch {
            issues += error.issues
            return nil
        }
    }

    @_spi(Codegen) public func sameInput(_ a: String, _ b: String) -> Bool { a.utf8.elementsEqual(b.utf8) }
}
