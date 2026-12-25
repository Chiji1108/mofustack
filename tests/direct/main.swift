import Foundation
import MofuSchema

let event = Event(title: "Print club", email: "host@example.org", capacity: 12,
                  startsOn: "2028-02-29", endsOn: "2028-03-01")
precondition(event.validate().isEmpty)
precondition(Event.Fields.capacity.validate(Int64.min).first?.code == "integer.unsafe")
precondition(Event.Fields.email.validate("bad").first?.message(.ja) == "メールアドレスを入力してください。")
var editor = EventForm.edit(event)
precondition(!editor.isDirty && editor.changedFields == [])
editor.draft.capacity = "-"
precondition(editor.isDirty && editor.changedFields == nil && editor.issues.first?.code == "type.integer")
precondition((try? editor.commit()) == nil)
precondition(editor.saved == event && editor.draft.capacity == "-")
editor.draft.capacity = "0012"
precondition(editor.isDirty && editor.changedFields == [])
editor.draft.capacity = "0032"
precondition((try? editor.commit { _ in [MofuIssue("app.closed")] }) == nil)
precondition(editor.saved == event && editor.draft.capacity == "0032")
precondition(editor.changedFields == ["capacity"])
let accepted = try editor.commit()
precondition(accepted == editor.saved && accepted.capacity == 32)
precondition(!editor.isDirty && editor.draft.capacity == "32")
editor.draft.capacity = "-"
editor.reset()
precondition(editor.issues.isEmpty && editor.draft.capacity == "32")
editor.draft.title = "é"
try editor.commit()
editor.draft.title = "e\u{301}"
precondition(editor.isDirty && editor.changedFields == ["title"])

var draft = EventForm(event)
draft.capacity = "-"
draft.email = "bad"
draft.endsOn = "2028-01-01"
let errors = draft.validate()
precondition(errors.map(\.code) == ["format.email", "type.integer", "compare.gte"])
precondition(EventForm.Fields.endsOn.issues(in: errors).first?.other == "startsOn")
precondition((try? draft.validated { _ in fatalError("Must skip local checks on invalid input") }) == nil)
for (raw, code) in [("", "required"), ("-1", "integer.minimum"), ("0", "integer.minimum"),
                    ("1 ", "type.integer"), ("1.0", "type.integer"), ("1e2", "type.integer"),
                    ("201", "integer.maximum"), ("9999999999999999999999", "integer.unsafe")] {
    precondition(EventForm.Fields.capacity.validate(raw).first?.code == code)
}
draft.capacity = "0012"
draft.email = event.email
draft.endsOn = event.endsOn
do {
    _ = try draft.validated { event in
        event.capacity > 10 ? [Event.Fields.capacity.issue("app.room")] : []
    }
    fatalError("Expected a local capacity error")
} catch {
    precondition(error.issues == [EventForm.Fields.capacity.issue("app.room")])
    precondition(error.issues[0].path == [.key("capacity")])
}
var saved = try draft.validated()
precondition(saved == event)
saved.title = ""
precondition(saved.validate() == Event.Fields.title.validate(""))
saved.title = "Print club"
let blocked = try? saved.validated { _ in [MofuIssue("app.closed", path: [.key("title")])] }
precondition(blocked == nil)

let rawID = "10000000-0000-4000-b000-000000000001"
precondition((try? MemberId("bad")) == nil)
let member = Member(id: try MemberId(rawID), name: "Ada", email: event.email)
precondition(Venue.undecided.validate().isEmpty)
let session = Session(startsAt: "09:00", endsAt: "09:00:00", speakers: [member],
                      venue: .online(VenueOnline(link: "file:///tmp")))
var workshop = Workshop(title: event.title, email: event.email, capacity: event.capacity,
                        startsOn: event.startsOn, endsOn: event.endsOn,
                        id: try WorkshopId(rawID), host: member, sessions: [session], publishedAt: nil)
precondition(workshop.price == 0)
workshop.sessions[0].speakers[0].name = ""
workshop.price = .nan
let nested = workshop.validate()
precondition(nested.map(\.code) == ["text.minLength", "format.url", "compare.gt", "type.number"])
precondition(nested.first?.path == [.key("sessions"), .index(0), .key("speakers"), .index(0), .key("name")])
precondition(Workshop.Fields.sessions.issues(in: nested).count == 3)
workshop.sessions[0].speakers[0] = member
workshop.sessions[0].venue = .studio(VenueStudio(room: "A"))
workshop.sessions[0].endsAt = "09:01"
workshop.price = 49.99
workshop.publishedAt = "2028-03-02T10:05:00.001Z"
workshop.notes = .value("Bring paper")
_ = try workshop.validated()
let repriced = try WorkshopPatch(price: 25).applying(to: workshop)
precondition(repriced.notes == .value("Bring paper") && repriced.price == 25)
let cleared = try WorkshopPatch(publishedAt: .value(nil), notes: .value(nil)).applying(to: repriced)
precondition(cleared.notes == .value(nil) && cleared.publishedAt == nil)
let delta = try WorkshopPatch.diff(from: workshop, to: cleared)
precondition(delta == WorkshopPatch(price: 25, publishedAt: .value(nil), notes: .value(nil)))
var incomplete = cleared
incomplete.host.name = "Other"
incomplete.notes = .missing
do {
    _ = try WorkshopPatch.diff(from: workshop, to: incomplete)
    preconditionFailure("unrepresentable changes must not be dropped")
} catch {
    precondition(error.issues.map(\.code) == ["patch.excluded", "patch.unset"])
    precondition(error.issues.map(\.path) == [[.key("host")], [.key("notes")]])
}
let invalid = WorkshopPatch(startsOn: "2030-02-01")
precondition(invalid.validate().isEmpty && (try? invalid.applying(to: workshop)) == nil)
do {
    _ = try WorkshopPatch(capacity: 0, startsOn: "2030-02-01").applying(to: workshop)
    fatalError("Expected a range error and a comparison with the original end date")
} catch {
    precondition(error.issues.map(\.code) == ["integer.minimum", "compare.gte"])
}
precondition(workshop.price == 49.99 && workshop.startsOn == "2028-02-29")
precondition(WorkshopPatch().notes == .missing)
let patch = WorkshopPatch(notes: .value(nil))
precondition(patch.notes == .value(nil) && patch.validate().isEmpty)
precondition(WorkshopPatch(startsOn: "2029-12-01").validate().isEmpty)
precondition(WorkshopPatch(startsOn: "2029-12-01", endsOn: "2001-01-01").validate().first?.code == "compare.gte")
print("Swift direct validation passed")
