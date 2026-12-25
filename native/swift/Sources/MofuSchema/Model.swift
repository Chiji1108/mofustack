/// Any generated type. Only generated code can conform to this protocol.
public protocol MofuGenerated: Sendable, Hashable {
    @_spi(Codegen) static var mofuRule: MofuRule<Self> { get }
}

/// A generated struct, or a generated enum with a struct in each case.
public protocol MofuValidatable: MofuGenerated {
    /// Every rule that this value breaks.
    func validate() -> [MofuIssue]

    /// Whether the values mean the same. UUIDs ignore case, and `09:00` is `09:00:00`.
    func sameValue(as other: Self) -> Bool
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

/// A generated struct.
public protocol MofuObject: MofuValidatable {
    @_spi(Codegen) func mofuVisit(_ other: Self, _ fields: inout some MofuVisitor)
    @_spi(Codegen) func mofuRelate(_ fields: inout MofuCollector)
    @_spi(Codegen) static func mofuRead(_ fields: inout MofuReader) -> Self?
}

extension MofuObject {
    public func validate() -> [MofuIssue] {
        var issues: [MofuIssue] = []
        ObjectRule().check(self, &issues)
        return issues
    }

    public func sameValue(as other: Self) -> Bool { changedFields(from: other).isEmpty }

    /// The names of the fields whose meaning differs.
    public func changedFields(from other: Self) -> [String] {
        var changes = Changes()
        mofuVisit(other, &changes)
        return changes.names
    }
}

/// A generated enum with a struct in each case. Its JSON is the struct with a tag beside the fields.
public protocol MofuVariant: MofuValidatable {
    @_spi(Codegen) static var mofuTag: String { get }
    @_spi(Codegen) static var mofuCases: [String] { get }
    @_spi(Codegen) func mofuVisit(_ other: Self, _ visitor: inout some MofuCaseVisitor)
    @_spi(Codegen) static func mofuRead(_ name: String, _ payload: inout MofuPayload) -> Self?
}

extension MofuVariant {
    public func validate() -> [MofuIssue] {
        var issues: [MofuIssue] = []
        VariantRule().check(self, &issues)
        return issues
    }

    public func sameValue(as other: Self) -> Bool {
        var visitor = SameCase()
        mofuVisit(other, &visitor)
        return visitor.same
    }
}

/// A generated enum without data.
public protocol MofuEnum: MofuGenerated, RawRepresentable, CaseIterable where RawValue == String {}

/// A generated type around checked text, such as an ID.
public protocol MofuBrand: MofuGenerated {
    var rawValue: String { get }

    @_spi(Codegen) static var mofuText: MofuTextRule { get }
    @_spi(Codegen) init(mofuChecked rawValue: String)
}

extension MofuBrand {
    /// Check text and keep it in the canonical spelling of its format.
    public init(_ rawValue: String) throws(MofuValidationError) {
        let rule = Self.mofuText
        if let issue = rule.violation(rawValue) { throw MofuValidationError(issues: [issue]) }
        self.init(mofuChecked: rule.canonical(rawValue))
    }

    /// Check text without wrapping it.
    public static func validate(_ rawValue: String) -> [MofuIssue] {
        mofuText.violation(rawValue).map { [$0] } ?? []
    }

    public static func == (a: Self, b: Self) -> Bool { a.rawValue.utf8.elementsEqual(b.rawValue.utf8) }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(rawValue.utf8.count)
        for byte in rawValue.utf8 { hasher.combine(byte) }
    }
}

/// Generated changes to a saved value.
public protocol MofuPatch: MofuObject {
    associatedtype MofuTarget: MofuObject

    @_spi(Codegen) static var mofuEmpty: Self { get }
    @_spi(Codegen) mutating func mofuVisit(_ saved: inout MofuTarget, _ fields: inout MofuChanges)
}

extension MofuPatch {
    /// Change a copy of `current` and check the result.
    public func applying(to current: MofuTarget) throws(MofuValidationError) -> MofuTarget {
        var patch = self, updated = current, fields = MofuChanges()
        patch.mofuVisit(&updated, &fields)
        return try updated.validated()
    }

    /// The patch that turns `before` into `after`. Fails if a patch cannot express the difference.
    public static func diff(from before: MofuTarget, to after: MofuTarget) throws(MofuValidationError) -> Self {
        _ = try before.validated()
        var patch = mofuEmpty, after = try after.validated()
        var fields = MofuChanges(taking: after.changedFields(from: before))
        patch.mofuVisit(&after, &fields)
        let issues = fields.finish()
        guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
        return patch
    }
}

// An SPI requirement needs a default. The generator always writes the real one.
extension MofuGenerated {
    @_spi(Codegen) public static var mofuRule: MofuRule<Self> { ungenerated() }
}

extension MofuObject {
    @_spi(Codegen) public static var mofuRule: MofuRule<Self> { ObjectRule() }
    @_spi(Codegen) public func mofuVisit(_: Self, _: inout some MofuVisitor) { ungenerated() }
    @_spi(Codegen) public func mofuRelate(_: inout MofuCollector) {}
    @_spi(Codegen) public static func mofuRead(_: inout MofuReader) -> Self? { ungenerated() }
}

extension MofuVariant {
    @_spi(Codegen) public static var mofuRule: MofuRule<Self> { VariantRule() }
    @_spi(Codegen) public static var mofuTag: String { ungenerated() }
    @_spi(Codegen) public static var mofuCases: [String] { ungenerated() }
    @_spi(Codegen) public func mofuVisit(_: Self, _: inout some MofuCaseVisitor) { ungenerated() }
    @_spi(Codegen) public static func mofuRead(_: String, _: inout MofuPayload) -> Self? { ungenerated() }
}

extension MofuEnum {
    @_spi(Codegen) public static var mofuRule: MofuRule<Self> { EnumRule() }
}

extension MofuBrand {
    @_spi(Codegen) public static var mofuRule: MofuRule<Self> { BrandRule() }
    @_spi(Codegen) public static var mofuText: MofuTextRule { ungenerated() }
    @_spi(Codegen) public init(mofuChecked _: String) { ungenerated() }
}

extension MofuPatch {
    @_spi(Codegen) public static var mofuEmpty: Self { ungenerated() }
    @_spi(Codegen) public mutating func mofuVisit(_: inout MofuTarget, _: inout MofuChanges) { ungenerated() }
}

func ungenerated(_ type: String = #function) -> Never {
    fatalError("\(type) is missing. Only generated types can conform to this protocol.")
}
