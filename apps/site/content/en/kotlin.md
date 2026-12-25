# Kotlin

Use a Kotlin data class and a text draft in a JVM or Android application.

## Add the library and Models.kt [#setup]

Generate [Event and EventForm](/docs/generate#model). Place `generated/Models.kt` in your Kotlin source set. Name the source checkout in `settings.gradle.kts`.

```kts
includeBuild("../native/kotlin")
```

Add the dependency to `build.gradle.kts`.

```kts
dependencies { implementation("dev.mofustack:mofu-schema:0.0.0") }
```

You need a Kotlin 2.3 compiler or later. Apps run on JVM 11 and Android 8.0 (API 26) or later. The example imports the default package. Adjust the import if you set `kotlinPackage`. Import shared types such as `MofuIssue` from `dev.mofustack.schema.*`.

## Keep the edit in a copy [#edit]

```kotlin
import dev.mofustack.generated.*

fun main() {
    val event = Event(title = "Print club", capacity = 12).validated().getOrThrow()
    val typing = EventForm(event).copy(capacity = "-")
    val issue = EventForm.Fields.capacity.validate(typing.capacity).single()
    check(issue.code == "type.integer")

    val saved = typing.copy(capacity = "0032").validated().getOrThrow()
    println(saved.capacity) // 32
}
```

Keep an `EventForm` in Compose state. In `onValueChange`, assign `draft = draft.copy(capacity = it)`. The draft retains a single minus sign even though the number is incomplete.

## Handle invalid input [#issues]

Use `validate()` for the complete issue list. `Event.Fields.capacity.issuesIn(issues)` selects a field. `validated()` returns a `Result`. In a UI, handle failure and keep the draft. The example calls `getOrThrow()` only for known good input.

## Enable JSON [#json]

Set `codecs: true` and regenerate. `kotlinx-serialization-json` comes with the Mofu Schema library. Read new input with `Json.decodeFromString(Event, text)`. Apply `plugin.serialization` in the application to write `Json.decodeFromString<Event>(text)` or to use generated models inside your own `@Serializable` classes. Read a saved model with `Event.restore(element)` where `element` is a `JsonElement`.
