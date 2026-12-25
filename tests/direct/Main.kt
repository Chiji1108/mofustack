import dev.mofustack.generated.*
import dev.mofustack.schema.*

fun main() {
    val event = Event(title = "Print club", email = "host@example.org", capacity = 12,
        startsOn = "2028-02-29", endsOn = "2028-03-01")
    check(event.validate().isEmpty())
    check(Event.Fields.capacity.validate(Long.MIN_VALUE).single().code == "integer.unsafe")
    check(Event.Fields.title.validate("\uD800").single().code == "text.unicode")
    check(Event.Fields.email.validate("bad").single().message(MofuLocale.JA) == "メールアドレスを入力してください。")
    val editor = EventForm.edit(event)
    check(!editor.isDirty && editor.changedFields == emptyList<String>())
    val invalidDraft = editor.withDraft(editor.draft.copy(capacity = "-"))
    check(invalidDraft.isDirty && invalidDraft.changedFields == null && invalidDraft.issues.single().code == "type.integer")
    check(invalidDraft.commit().isFailure && invalidDraft.saved == event && invalidDraft.draft.capacity == "-")
    val equivalent = EventForm.edit(event, editor.draft.copy(capacity = "0012"))
    check(equivalent.isDirty && equivalent.changedFields!!.isEmpty())
    val edited = equivalent.withDraft(equivalent.draft.copy(capacity = "0032"))
    check(edited.commit { listOf(MofuIssue("app.closed")) }.isFailure)
    check(edited.changedFields == listOf("capacity") && edited.saved == event && edited.draft.capacity == "0032")
    val accepted = edited.commit().getOrThrow()
    check(!accepted.isDirty && accepted.saved.capacity == 32L && accepted.draft.capacity == "32")
    val restored = accepted.withDraft(accepted.draft.copy(capacity = "-")).reset()
    check(restored.issues.isEmpty() && restored.draft.capacity == "32")
    val renamed = EventForm.edit(event.copy(title = "é"), editor.draft.copy(title = "e\u0301"))
    check(renamed.isDirty && renamed.changedFields == listOf("title"))

    var draft = EventForm(event).copy(capacity = "-", email = "bad", endsOn = "2028-01-01")
    val errors = draft.validate()
    check(errors.map { it.code } == listOf("format.email", "type.integer", "compare.gte"))
    check(EventForm.Fields.endsOn.issuesIn(errors).single().other == "startsOn")
    check(draft.validated { error("Must skip local checks on invalid input") }.exceptionOrNull() is MofuValidationException)
    for ((raw, code) in mapOf("" to "required", "-1" to "integer.minimum", "0" to "integer.minimum",
        "1 " to "type.integer", "1.0" to "type.integer", "1e2" to "type.integer",
        "201" to "integer.maximum", "9999999999999999999999" to "integer.unsafe")) {
        check(EventForm.Fields.capacity.validate(raw).single().code == code)
    }
    draft = draft.copy(capacity = "0012", email = event.email, endsOn = event.endsOn)
    val error = draft.validated {
        if (it.capacity > 10) listOf(Event.Fields.capacity.issue("app.room")) else emptyList()
    }.exceptionOrNull() as MofuValidationException
    check(error.issues.single() == EventForm.Fields.capacity.issue("app.room"))
    check(error.issues.single().path == listOf(MofuPathPart.Key("capacity")))
    val saved = draft.validated().getOrThrow()
    check(saved == event)
    check(saved.copy(title = "").validate() == Event.Fields.title.validate(""))
    check(saved.validated { listOf(MofuIssue("app.closed")) }.isFailure)

    val rawID = "10000000-0000-4000-b000-000000000001"
    check(MemberId.parse("bad").isFailure)
    val member = Member(MemberId.parse(rawID).getOrThrow(), "Ada", event.email)
    check(Venue.Undecided.validate().isEmpty())
    val session = Session("09:00", "09:00:00", listOf(member.copy(name = "")),
        Venue.Online(VenueOnline(link = "file:///tmp")))
    val workshop = Workshop(title = event.title, email = event.email, capacity = event.capacity,
        startsOn = event.startsOn, endsOn = event.endsOn, id = WorkshopId.parse(rawID).getOrThrow(),
        host = member, sessions = listOf(session), publishedAt = null)
    check(workshop.price == 0.0)
    val nested = workshop.copy(price = Double.NaN).validate()
    check(nested.map { it.code } == listOf("text.minLength", "format.url", "compare.gt", "type.number"))
    check(nested.first().path == listOf(MofuPathPart.Key("sessions"), MofuPathPart.Index(0),
        MofuPathPart.Key("speakers"), MofuPathPart.Index(0), MofuPathPart.Key("name")))
    check(Workshop.Fields.sessions.issuesIn(nested).size == 3)
    val corrected = session.copy(speakers = listOf(member), endsAt = "09:01", venue = Venue.Studio(VenueStudio("A")))
    val checked = workshop.copy(sessions = listOf(corrected), price = 49.99, publishedAt = "2028-03-02T10:05:00.001Z",
        notes = MofuField.Value("Bring paper")).validated().getOrThrow()
    val repriced = WorkshopPatch(price = 25.0).applyTo(checked).getOrThrow()
    check(repriced.notes == MofuField.Value("Bring paper") && repriced.price == 25.0)
    val cleared = WorkshopPatch(publishedAt = MofuField.Value(null), notes = MofuField.Value(null))
        .applyTo(repriced).getOrThrow()
    check(cleared.notes == MofuField.Value(null) && cleared.publishedAt == null)
    val delta = WorkshopPatch.diff(checked, cleared).getOrThrow()
    check(delta == WorkshopPatch(price = 25.0, publishedAt = MofuField.Value(null), notes = MofuField.Value(null)))
    val unsupported = cleared.copy(host = cleared.host.copy(name = "Other"), notes = MofuField.Missing)
    val patchError = WorkshopPatch.diff(checked, unsupported).exceptionOrNull()
    check(patchError is MofuValidationException)
    check(patchError.issues.map { it.code } == listOf("patch.excluded", "patch.unset"))
    check(patchError.issues.map { it.path } == listOf(listOf(MofuPathPart.Key("host")), listOf(MofuPathPart.Key("notes"))))
    val invalid = WorkshopPatch(startsOn = "2030-02-01")
    check(invalid.validate().isEmpty() && invalid.applyTo(checked).isFailure)
    val mixed = invalid.copy(capacity = 0).applyTo(checked).exceptionOrNull() as MofuValidationException
    check(mixed.issues.map { it.code } == listOf("integer.minimum", "compare.gte"))
    check(checked.price == 49.99 && checked.startsOn == "2028-02-29")
    check(WorkshopPatch().notes == MofuField.Missing)
    val patch = WorkshopPatch(notes = MofuField.Value(null))
    check(patch.notes == MofuField.Value(null) && patch.validate().isEmpty())
    check(WorkshopPatch(startsOn = "2029-12-01").validate().isEmpty())
    check(WorkshopPatch(startsOn = "2029-12-01", endsOn = "2001-01-01").validate().single().code == "compare.gte")
    println("Kotlin direct validation passed")
}
