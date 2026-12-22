/// The draft may be invalid while typing. Only a successful commit replaces the saved record.
public protocol MofuDraft: Equatable, Sendable {
    associatedtype MofuModel: Sendable

    init(_ saved: MofuModel)
    func validate() -> [MofuIssue]
    func validated(_ extra: (MofuModel) -> [MofuIssue]) throws(MofuValidationError) -> MofuModel
    func changedFields(from saved: MofuModel) -> [String]?
}

extension MofuDraft {
    public static func edit(_ saved: MofuModel) -> MofuEditor<Self> { MofuEditor(saved) }
}

public struct MofuEditor<Draft: MofuDraft>: Sendable {
    public private(set) var saved: Draft.MofuModel
    private var initial: Draft
    public var draft: Draft

    fileprivate init(_ saved: Draft.MofuModel) {
        self.saved = saved
        initial = Draft(saved)
        draft = initial
    }

    public var isDirty: Bool { draft != initial }
    public var issues: [MofuIssue] { draft.validate() }
    public var changedFields: [String]? { draft.changedFields(from: saved) }

    public mutating func reset() { draft = initial }

    @discardableResult
    public mutating func commit(
        _ extra: (Draft.MofuModel) -> [MofuIssue] = { _ in [] }
    ) throws(MofuValidationError) -> Draft.MofuModel {
        let value = try draft.validated(extra)
        self = Self(value)
        return value
    }
}
