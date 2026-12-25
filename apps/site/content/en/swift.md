# Swift

Edit a generated struct in Swift 6 and validate text before assigning the new capacity.

## Add MofuSchema and Models.swift [#setup]

Generate [Event and EventForm](/docs/generate#model). In Xcode, choose *File › Add Package Dependencies › Add Local*, select the source checkout, and add `generated/Models.swift` to your target. In a package, save this `Package.swift` next to the generated directory. You need a Swift 6.1 compiler or later. Apps run on iOS 13 and macOS 10.15 or later.

```swift
// swift-tools-version: 6.1
import PackageDescription

let package = Package(
    name: "MyApp",
    platforms: [.macOS(.v13)],
    dependencies: [.package(name: "mofustack", path: "..")],
    targets: [
        .executableTarget(
            name: "MyApp",
            dependencies: [.product(name: "MofuSchema", package: "mofustack")],
            path: ".",
            sources: ["main.swift", "generated/Models.swift"])
    ]
)
```

## Edit the draft [#edit]

Save this file as `main.swift` and run `swift run`.

```swift
import MofuSchema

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

## Show validation errors [#issues]

`event.validate()` returns all issues. `Event.Fields.capacity.issues(in: issues)` selects issues for that field. Use `issue.message(.ja)` to display the Japanese message. For precise change detection use `sameValue(as:)`, including for differently normalized Unicode strings.

## Read JSON when needed [#json]

Set `codecs: true` and regenerate. Use `try MofuJSON.decode(Event.self, from: data)` for new input and `try MofuJSON.restore(Event.self, from: data)` for a stored model. The restore path requires all fields with defaults.
