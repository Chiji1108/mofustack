package dev.mofustack.schema

import dev.mofustack.schema.codegen.MofuCodegenApi
import dev.mofustack.schema.codegen.MofuCollector

/**
 * A generated form. It copies a model and keeps numbers and instants as the text in their inputs.
 *
 * The draft may be invalid while typing. Only a successful commit replaces the saved record.
 */
public interface MofuDraft<M : MofuObject<M>> {
    @MofuCodegenApi
    public val mofuType: MofuFormType<M, *>

    /** Every rule that the inputs break. */
    public fun validate(): List<MofuIssue> = buildList { mofuType.collect(this@MofuDraft, this) }

    /** Read the model from the inputs. Application-only checks run after the portable checks pass. */
    public fun validated(extra: (M) -> List<MofuIssue> = { emptyList() }): Result<M> {
        val issues = mutableListOf<MofuIssue>()
        val model = mofuType.collect(this, issues) ?: return failure(issues)
        return extra(model).let { if (it.isEmpty()) Result.success(model) else failure(it) }
    }

    /** The fields whose meaning changed, or null while the inputs are invalid. */
    public fun changedFields(saved: M): List<String>? = validated().getOrNull()?.changedFields(saved)
}

/** The companion of a generated form. */
public abstract class MofuFormType<M : MofuObject<M>, D : MofuDraft<M>> {
    @MofuCodegenApi
    protected abstract fun open(saved: M): D

    @MofuCodegenApi
    protected abstract fun collect(draft: D, fields: MofuCollector): M?

    /** Start editing a copy of [saved], or go on with a [draft]. */
    public fun edit(saved: M, draft: D = start(saved)): MofuEditor<M, D> = MofuEditor(saved, draft, ::open)

    private fun start(saved: M) = open(saved)

    /** The model, unless an input broke a rule. */
    internal fun collect(draft: MofuDraft<M>, issues: MutableList<MofuIssue>): M? {
        val fields = MofuCollector()
        @Suppress("UNCHECKED_CAST")
        val model = collect(draft as D, fields)
        val start = issues.size
        fields.finish(issues)
        return model.takeIf { issues.size == start }
    }
}

/** Immutable snapshot. Keep the keyboard's editing state in your UI and supply the current draft. */
public class MofuEditor<M : MofuObject<M>, D : MofuDraft<M>> internal constructor(
    /** The last accepted value. */
    public val saved: M,
    /** The values that inputs read and write. */
    public val draft: D,
    private val open: (M) -> D,
) {
    /** Whether any input differs from when editing began. */
    public val isDirty: Boolean get() = draft != open(saved)

    /** Every rule that the draft breaks. */
    public val issues: List<MofuIssue> get() = draft.validate()

    /** The fields whose meaning changed, or null while the draft is invalid. */
    public val changedFields: List<String>? get() = draft.changedFields(saved)

    /** The same edit with other inputs. */
    public fun withDraft(value: D): MofuEditor<M, D> = MofuEditor(saved, value, open)

    /** Throw the draft away. */
    public fun reset(): MofuEditor<M, D> = withDraft(open(saved))

    /** Accept the draft as the new saved value. After a failure, keep this editor. */
    public fun commit(extra: (M) -> List<MofuIssue> = { emptyList() }): Result<MofuEditor<M, D>> =
        draft.validated(extra).map { MofuEditor(it, open(it), open) }
}
