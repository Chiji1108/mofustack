# Swift

Edit a generated struct in Swift 6 and validate text before assigning the new capacity.

## Add Models.swift [#setup]

Generate [Event and EventForm](/docs/generate#model) and include `generated/Models.swift` in your Swift target. Save the example as `main.swift` next to the generated directory.

## Edit the draft [#edit]

```swift
let event = try Event(title: "Print club", capacity: 12).validated()
var draft = EventForm(event)
draft.capacity = "-"
let issue = EventForm.Fields.capacity.validate(draft.capacity).first
precondition(issue?.code == "type.integer")

draft.capacity = "0032"
let saved = try draft.validated()
print(saved.capacity) // 32
```

The draft stores capacity as a String. You can bind `$draft.capacity` to a SwiftUI `TextField`. The model stores an `Int64`. The original event still has capacity 12. Models are `Hashable`, so you can pass them to `NavigationLink(value:)` or put them in a `Set`. Use `allCases` to list the options of a generated enum.

```bash
swiftc -swift-version 6 generated/Models.swift main.swift -o event
./event
```

## Show validation errors [#issues]

`event.validate()` returns all issues. `Event.Fields.capacity.issues(in: issues)` selects issues for that field. Use `issue.message(.ja)` to display the Japanese message. For precise change detection use `sameValue(as:)`, including for differently normalized Unicode strings.

## Read JSON when needed [#json]

Set `codecs: true` and regenerate. Use `try MofuJSON.decode(Event.self, from: data)` for new input and `try MofuJSON.restore(Event.self, from: data)` for a stored model. The restore path requires all fields with defaults.
