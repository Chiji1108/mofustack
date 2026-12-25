/// A generated form. It copies a model and keeps numbers and instants as the text in their inputs.
///
/// The draft may be invalid while typing. Only a successful commit replaces the saved record.
public protocol MofuDraft: Equatable, Sendable {
    associatedtype MofuModel: MofuObject

    init(_ saved: MofuModel)
    @_spi(Codegen) func mofuCollect(_ fields: inout MofuCollector) -> MofuModel?
}

extension MofuDraft {
    @_spi(Codegen) public func mofuCollect(_: inout MofuCollector) -> MofuModel? { ungenerated() }

    /// Start editing a copy of `saved`.
    public static func edit(_ saved: MofuModel) -> MofuEditor<Self> { MofuEditor(saved) }

    /// Every rule that the inputs break.
    public func validate() -> [MofuIssue] {
        var fields = MofuCollector(), issues: [MofuIssue] = []
        _ = mofuCollect(&fields)
        fields.finish(&issues)
        return issues
    }

    /// Read the model from the inputs. Application-only checks run after the portable checks pass.
    public func validated(
        _ extra: (MofuModel) -> [MofuIssue] = { _ in [] }
    ) throws(MofuValidationError) -> MofuModel {
        var fields = MofuCollector(), issues: [MofuIssue] = []
        let value = mofuCollect(&fields)
        fields.finish(&issues)
        guard issues.isEmpty, let value else { throw MofuValidationError(issues: issues) }
        issues = extra(value)
        guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
        return value
    }

    /// The fields whose meaning changed, or nil while the inputs are invalid.
    public func changedFields(from saved: MofuModel) -> [String]? {
        (try? validated())?.changedFields(from: saved)
    }
}

/// The last accepted value together with a draft that may be invalid for now.
public struct MofuEditor<Draft: MofuDraft>: Sendable {
    /// The last accepted value.
    public private(set) var saved: Draft.MofuModel
    private var initial: Draft
    /// The values that inputs read and write.
    public var draft: Draft

    init(_ saved: Draft.MofuModel) {
        self.saved = saved
        initial = Draft(saved)
        draft = initial
    }

    /// Whether any input differs from when editing began.
    public var isDirty: Bool { draft != initial }

    /// Every rule that the draft breaks.
    public var issues: [MofuIssue] { draft.validate() }

    /// The fields whose meaning changed, or nil while the draft is invalid.
    public var changedFields: [String]? { draft.changedFields(from: saved) }

    /// Throw the draft away.
    public mutating func reset() { draft = initial }

    /// Accept the draft as the new saved value. An invalid draft stays as it is.
    @discardableResult
    public mutating func commit(
        _ extra: (Draft.MofuModel) -> [MofuIssue] = { _ in [] }
    ) throws(MofuValidationError) -> Draft.MofuModel {
        let value = try draft.validated(extra)
        self = Self(value)
        return value
    }
}
