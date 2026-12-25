import Foundation
import MofuSchema

// Compiled with the settings of a new Xcode project. Other actors check and compare models without waiting.
actor Store {
    private var saved: [Event] = []

    func add(_ event: Event) throws -> [String] {
        let checked = try event.validated()
        let names = saved.last.map { checked.changedFields(from: $0) } ?? []
        saved.append(checked)
        return names
    }
}

@concurrent func issues(of event: Event) async -> [MofuIssue] {
    let field = Event.Fields.title
    return field.issues(in: event.validate()) + EventForm.Fields.capacity.validate("-")
}

@concurrent func reschedule(_ event: Event, to text: String) async throws -> Event {
    var editor = EventForm.edit(event)
    editor.draft.capacity = text
    return try editor.commit()
}
