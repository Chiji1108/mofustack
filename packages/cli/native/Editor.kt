interface MofuDraft<M> {
    fun validate(): List<MofuIssue>
    fun validated(extra: (M) -> List<MofuIssue> = { emptyList() }): Result<M>
    fun changedFields(saved: M): List<String>?
}

/** Immutable snapshot. Keep the keyboard's editing state in your UI and supply the current draft. */
class MofuEditor<M, D : MofuDraft<M>> internal constructor(
    val saved: M,
    val draft: D,
    private val from: (M) -> D,
) {
    val isDirty: Boolean get() = draft != from(saved)
    val issues: List<MofuIssue> get() = draft.validate()
    val changedFields: List<String>? get() = draft.changedFields(saved)

    fun withDraft(value: D) = MofuEditor(saved, value, from)
    fun reset() = withDraft(from(saved))

    fun commit(extra: (M) -> List<MofuIssue> = { emptyList() }): Result<MofuEditor<M, D>> =
        draft.validated(extra).map { MofuEditor(it, from(it), from) }
}
