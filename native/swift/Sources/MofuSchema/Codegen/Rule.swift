/// One field of the schema. The same object checks a value, compares it, reads it from JSON and
/// reads it from the text of an input.
///
/// Subclasses hold constants only.
@_spi(Codegen) public class MofuRule<Value: Sendable>: @unchecked Sendable {
    /// Report what is wrong. Paths start at this value.
    func check(_ value: Value, _ issues: inout [MofuIssue]) {}

    func key(_ value: Value) -> Key { .opaque }

    func same(_ a: Value, _ b: Value) -> Bool { key(a).order(key(b)) == 0 }

    /// Read the text of an input. Only numbers and instants have one.
    func parse(_ text: String) throws(MofuValidationError) -> Value { throw MofuValidationError("type.text") }

    /// Read a value and check it.
    func read(_ input: Input, _ issues: inout [MofuIssue]) -> Value? { ungenerated() }

    /// Whether JSON leaves the key out.
    func isAbsent(_ value: Value) -> Bool { false }

    func write(_ value: Value, to encoder: any Encoder) throws {}

    /// Report through `check` and keep the value only if nothing was wrong.
    final func accept(_ value: Value, _ issues: inout [MofuIssue]) -> Value? {
        let start = issues.count
        check(value, &issues)
        return start == issues.count ? value : nil
    }

    /// A key that can be left out.
    public final func optional() -> MofuRule<Value?> { OptionalRule(self, absent: true) }

    /// A value that can be null.
    public final func nullable() -> MofuRule<Value?> { OptionalRule(self, absent: false) }

    /// An ordered list.
    public final func array(min: Int? = nil, max: Int? = nil) -> MofuRule<[Value]> {
        ArrayRule(items: self, min: min, max: max)
    }
}

extension MofuRule where Value: Hashable {
    /// A key that can be left out or hold null.
    public final func presence() -> MofuRule<MofuField<Value>> { PresenceRule(self) }
}

private final class OptionalRule<Value: Sendable>: MofuRule<Value?>, @unchecked Sendable {
    let inner: MofuRule<Value>
    let absent: Bool

    init(_ inner: MofuRule<Value>, absent: Bool) {
        self.inner = inner
        self.absent = absent
    }

    override func check(_ value: Value?, _ issues: inout [MofuIssue]) {
        if let value { inner.check(value, &issues) }
    }

    override func key(_ value: Value?) -> Key { value.map(inner.key) ?? (absent ? .missing : .null) }

    override func same(_ a: Value?, _ b: Value?) -> Bool {
        switch (a, b) {
        case (.none, .none): true
        case let (.some(a), .some(b)): inner.same(a, b)
        default: false
        }
    }

    override func parse(_ text: String) throws(MofuValidationError) -> Value? {
        text.isEmpty ? nil : try inner.parse(text)
    }

    // The outer optional indicates success. The inner optional belongs to the model.
    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Value?? {
        switch input.raw {
        case nil where absent, .null where !absent: .some(nil)
        default: inner.read(input, &issues).map { .some($0) }
        }
    }

    override func isAbsent(_ value: Value?) -> Bool { absent && value == nil }

    override func write(_ value: Value?, to encoder: any Encoder) throws {
        if let value { return try inner.write(value, to: encoder) }
        var out = encoder.singleValueContainer()
        try out.encodeNil()
    }
}

private final class PresenceRule<Value: Sendable & Hashable>: MofuRule<MofuField<Value>>, @unchecked Sendable {
    let inner: MofuRule<Value>

    init(_ inner: MofuRule<Value>) { self.inner = inner }

    override func check(_ value: MofuField<Value>, _ issues: inout [MofuIssue]) {
        if case let .value(value) = value { inner.check(value, &issues) }
    }

    override func key(_ value: MofuField<Value>) -> Key { value.supplied.map(inner.key) ?? .missing }

    override func same(_ a: MofuField<Value>, _ b: MofuField<Value>) -> Bool {
        switch (a, b) {
        case (.missing, .missing): true
        case let (.value(a), .value(b)): inner.same(a, b)
        default: false
        }
    }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> MofuField<Value>? {
        input.raw == nil ? .missing : inner.read(input, &issues).map { .value($0) }
    }

    override func isAbsent(_ value: MofuField<Value>) -> Bool { value == .missing }

    override func write(_ value: MofuField<Value>, to encoder: any Encoder) throws {
        if case let .value(value) = value { try inner.write(value, to: encoder) }
    }
}

private final class ArrayRule<Item: Sendable>: MofuRule<[Item]>, @unchecked Sendable {
    let items: MofuRule<Item>
    let min: Int?, max: Int?

    init(items: MofuRule<Item>, min: Int?, max: Int?) {
        self.items = items
        self.min = min
        self.max = max
    }

    private func size(_ count: Int, _ issues: inout [MofuIssue]) {
        if let issue = violation(count, min, max, "array.minItems", "array.maxItems") { issues.append(issue) }
    }

    override func check(_ value: [Item], _ issues: inout [MofuIssue]) {
        size(value.count, &issues)
        for (i, item) in value.enumerated() {
            let start = issues.count
            items.check(item, &issues)
            issues.nest(from: start, under: .index(i))
        }
    }

    override func same(_ a: [Item], _ b: [Item]) -> Bool { a.elementsEqual(b, by: items.same) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> [Item]? {
        guard case .array(let values) = input.raw else { return input.mismatch("type.array", &issues) }
        size(values.count, &issues)
        return values.enumerated().compactMap { i, value in
            let start = issues.count
            defer { issues.nest(from: start, under: .index(i)) }
            return items.read(input.inside(value), &issues)
        }
    }

    override func write(_ value: [Item], to encoder: any Encoder) throws {
        var out = encoder.unkeyedContainer()
        for item in value { try out.encode(Written(rule: items, value: item)) }
    }
}

func violation(_ n: Int, _ min: Int?, _ max: Int?, _ low: String, _ high: String) -> MofuIssue? {
    if let min, n < min { return MofuIssue(low, limit: Double(min)) }
    if let max, n > max { return MofuIssue(high, limit: Double(max)) }
    return nil
}
