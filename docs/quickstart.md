# Mofu Schema

Declare a model in TypeScript. Validate a field while someone types, a complete model before saving, or a JSON request on arrival. Generate Swift structs, Kotlin data classes and Rust structs with the same constraints. Each client runs locally.

[日本語](../README.md) · [Exact values](values.md) · [Forms](forms.md) · [TypeScript](../examples/workshop/main.ts) · [React](../examples/workshop/web/editor.tsx) · [SwiftUI](../examples/workshop/swiftui/WorkshopEditor.swift) · [Compose](../examples/workshop/compose/src/main/kotlin/dev/mofustack/editor/MainActivity.kt) · [Rust](../examples/workshop/rust/main.rs)

## Try the checkout

This is an unpublished source preview. From the repository root, use Node.js 24.12+ and npm.

```sh
npm ci
npm run demo
npm run demo:receipt
npm run demo:reactions
npm run demo:workshop
```

The core has zero runtime dependencies. TypeScript works immediately after building the package. Set `strict` and `exactOptionalPropertyTypes` in your app. For the `.ts` imports in these Node examples, type-check with `noEmit` and [`allowImportingTsExtensions`](https://www.typescriptlang.org/tsconfig/allowImportingTsExtensions.html) enabled. If you emit JavaScript with TypeScript 5.7 or later, [`rewriteRelativeImportExtensions`](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-7.html) can rewrite relative imports for the emitted files.

## Start at an input field

The example combines the [model](../examples/workshop/mofu.schema.ts) and [form](../examples/workshop/mofu.forms.ts) in one `mofu.schema.ts`. Use the model alone by omitting the Forms import and the two EventForm exports.

```ts
import { form } from '@mofustack/forms'
import { date, email, integer, object, text, type Infer, type Input } from '@mofustack/schema'

export const Event = object({
  title: text().min(1).max(60),
  email: email(),
  capacity: integer().min(1).max(200),
  startsOn: date(),
  endsOn: date(),
}).compare('endsOn', '>=', 'startsOn')

export const EventForm = form(Event)
export type Event = Infer<typeof Event>
export type EventForm = Input<typeof EventForm>
```

`Event` is the type you save. `EventForm` is the editable input. A user can type `-` and finish their edit without losing the text. The saved model stays unchanged until validation succeeds.

```ts
import { Event, EventForm } from './mofu.schema.ts'

const saved = Event.create({
  title: 'Print club', email: 'studio@example.org', capacity: 12,
  startsOn: '2028-03-12', endsOn: '2028-03-14',
})
const draft = EventForm.from(saved)
draft.capacity = '-'
console.log(EventForm.fields.capacity.validate(draft.capacity)[0]?.code) // type.integer

draft.capacity = '0032'
draft.endsOn = '2028-03-11'
const issues = EventForm.validate(draft)
console.log(EventForm.fields.endsOn.issuesIn(issues)[0]?.code) // compare.gte

draft.endsOn = '2028-03-14'
const result = EventForm.safeParse(draft)
if (result.success) console.log(result.data.capacity) // 32
```

Use `Event.create({...})` when writing a typed value. Your editor can suggest keys and tags, and TypeScript checks required fields. Use `Event.parse(input)` for unknown data. Both validate at runtime and throw a `ValidationError` on failure. Use `.safeParse(input)` for a discriminated result, and `.validate(input)` for an issue list. Both schemas implement [Standard Schema v1](https://standardschema.dev/schema). Pass them directly to a compatible form validator. Parse on submit to obtain the converted output.

## Use the local packages

From the checkout root after `npm ci`, create a small local consumer. `npm pack` builds local archives. Keep the `.tgz` files with this example so `npm ci --offline` can reproduce the installation.

```sh
npm run build
root="$PWD"
mkdir my-app && cd my-app
npm init -y
npm pkg set type=module
npm pack --offline --silent "$root/packages/schema"
npm install --offline ./mofustack-schema-*.tgz
```

That is enough for the model, validation, type inference and JSON conversion. Add the optional Forms package in the same shell for the input field example.

```sh
npm pack --offline --silent "$root/packages/forms"
npm install --offline ./mofustack-forms-*.tgz
```

For TypeScript alone, save your declaration as `mofu.schema.ts` and import it in the app. To also generate native code, run the following before creating that file.

```sh
npm pack --offline --silent "$root/packages/cli"
npm install -D --offline ./mofustack-cli-*.tgz
npm exec --offline -- mofu init
npm exec --offline -- mofu generate
node --input-type=module -e "import { Profile } from './mofu.schema.ts'; console.log(Profile.parse({ name: 'Ada', bio: null }))"
npm exec --offline -- mofu generate --check
```

`init` creates the [Profile](../examples/profile/mofu.schema.ts) and its [config](../examples/profile/mofu.config.ts). Replace the declaration with the Event example above to generate `Event` and `EventForm`. Alternatively, export the form and re-export the model in `mofu.forms.ts`, then set `schema: 'mofu.forms.ts'` in the [config](../examples/workshop/mofu.config.ts). Use named exports for models. Keep helper functions and host-only refinements in the application. Only use trusted TypeScript declarations and configuration, since the CLI imports them into Node.js.

Each local archive includes a small runnable example. See the guides for [Schema](../packages/schema/README.md), [Forms](../packages/forms/README.md) and the [CLI](../packages/cli/README.md).

## Use native types directly

Set `codecs: false` in `mofu.config.ts` if your native code does not read or write JSON. The [checked-in Workshop](../examples/workshop/generated) uses this setting. It includes generated field descriptors, raw text controls and model validation.

```ts
import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  codecs: false,
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
})
```

A generated file holds your models. What all of them share, such as `MofuIssue` and the checks behind `email()`, comes from one library for each language. Add it to your app once. Give it the version of the CLI that generated the files. The libraries are unpublished too, so the examples take them from the checkout that contains `my-app`.

| | Library | Smallest target |
| --- | --- | --- |
| Swift | [`MofuSchema`](../native/swift) in the package at the root of this repository | Swift 6.1 compiler, iOS 13, macOS 10.15 |
| Kotlin | [`dev.mofustack:mofu-schema`](../native/kotlin) with `kotlinx-serialization-json` | Kotlin 2.3 compiler, JVM 11, Android API 26 |
| Rust | [`mofu-schema`](../native/rust), with `serde` only if you keep the codecs | Rust 1.88 |

### Swift

In Xcode, choose *File › Add Package Dependencies › Add Local* and select the checkout. Then add `Models.swift` to your target. This `Package.swift` does the same.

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

A SwiftUI `TextField` can bind directly to `$draft.capacity`.

```swift
import MofuSchema

func edit(_ current: Event, text: String) throws(MofuValidationError) -> Event {
    var draft = EventForm(current)
    draft.capacity = text
    return try draft.validated()
}
```

### Kotlin

Add the checkout to `settings.gradle.kts` and the library to `build.gradle.kts`. Place `Models.kt` in your Kotlin source set.

```kts
includeBuild("../native/kotlin")
```

```kts
dependencies { implementation("dev.mofustack:mofu-schema:0.0.0") }
```

The package of the models defaults to `dev.mofustack.generated`. Change `kotlinPackage` in the config if needed. Import `dev.mofustack.schema.*` for shared types such as `MofuIssue`.

```kt
import dev.mofustack.generated.*

fun edit(current: Event, text: String): Result<Event> =
    EventForm(current).copy(capacity = text).validated()
```

### Rust

Add the generated crate as a local [Cargo path dependency](https://doc.rust-lang.org/cargo/reference/specifying-dependencies.html#specifying-path-dependencies) in your application's `Cargo.toml`. It depends on the library by itself. The patch only tells Cargo to look in the checkout. The paths are relative to that file.

```toml
[dependencies]
mofu-models = { path = "generated" }

[patch.crates-io]
mofu-schema = { path = "../native/rust" }
```

The generated crate also exports the shared types. Borrow for live validation and consume the draft when ready.

```rust
use mofu_models::{Event, EventForm, MofuValidationError};

fn edit(current: Event, text: String) -> Result<Event, MofuValidationError> {
    let mut draft = EventForm::from(current);
    draft.capacity = text;
    draft.validated()
}
```

| What to do | Swift | Kotlin | Rust |
| --- | --- | --- | --- |
| Check the text in a single field | `EventForm.Fields.capacity.validate("-")` | `EventForm.Fields.capacity.validate("-")` | `EventForm::CAPACITY.validate("-")` |
| Check a numeric model field | `Event.Fields.capacity.validate(0)` | `Event.Fields.capacity.validate(0)` | `Event::CAPACITY.validate(0)` |
| Check an edited model | `event.validate()` | `event.validate()` | `event.validate()` |
| Obtain a checked model | `try event.validated()` | `event.validated().getOrThrow()` | `event.validated()?` |
| Find errors for a field | `Event.Fields.endsOn.issues(in: issues)` | `Event.Fields.endsOn.issuesIn(issues)` | `Event::ENDS_ON.issues_in(&issues)` |
| Show a Japanese message | `issue.message(.ja)` | `issue.message(MofuLocale.JA)` | `issue.message(MofuLocale::Ja)` |

Swift and Kotlin return issue lists from `validate`. Rust returns a `Result` with all issues in `error.issues`. Constructors support incomplete edits. Call validation again after changing a value. See the runnable [Swift](../tests/direct/main.swift), [Kotlin](../tests/direct/Main.kt) and [Rust](../tests/direct/main.rs) examples for custom checks, typed IDs, nested choices and updates.

## Reuse and update models

- Use `Event.shape.email` to reuse a field. `pick` and `omit` keep relevant checks. `extend` adds new keys. Name a shared model once and refer to it from other declarations.
- `uuid().brand('MemberId')` accepts a string and returns a branded ID. Native IDs have checked constructors or parsers.
- `variant('kind', { undecided: object({}), studio: object({ room: text() }) })` narrows by tag. The wire shape is flat, such as `{"kind":"studio","room":"A"}`.
- `Workshop.omit('id', 'host').partial()` allows changes to selected keys. Missing means leave untouched, `null` explicitly clears a nullable field. Top-level defaults are removed. Nested records and lists are replaced as units.
- Export the original model and the patch. `WorkshopPatch.applyTo(current, changes)` validates the merged state, including checks against unchanged fields. Use `try patch.applying(to: current)`, `patch.applyTo(current)` or `patch.apply_to(current)?` in the generated languages.
- `.refine(test, Event.fields.email.issue('app.domain', 'Use your work email.'))` is a local check on valid output. Native save hooks accept application code too. Use declarative `compare` for checks that must travel to every target.

## Portable rules

`optional()` permits omission. `nullable()` permits an explicit null. `default()` fills an absent key. Unknown properties and explicit `undefined` fail. Strings count Unicode scalar values. Integers are safe JavaScript integers, and numbers are finite binary64 values. Comparisons skip missing, null and invalid operands. Each issue carries an ordered path and a code, plus a bound or another field name where applicable.

`email` and `url` use narrow ASCII profiles, with HTTP and HTTPS only. `uuid` checks the hexadecimal shape. `date` is Gregorian, `time` uses 24-hour local time with optional seconds, and `dateTime` takes UTC timestamps with seconds and optional three-digit milliseconds. These are portable strings. The [contract](contract.md) gives exact boundaries. Use `instant()` for a UTC timeline with offset input and nanosecond precision. `emoji()` accepts one fully-qualified Unicode Emoji 18.0 sequence, including a family or flag. See [the reaction example](../examples/reactions/main.ts).

`form` selects eligible numeric and instant fields. To limit the conversion to one field, write `form(Event, 'capacity')`. Empty text produces a `required` error for a non-null required key. It omits an optional key and maps to null for a required nullable key. A key with a default or both absence and null needs an explicit editing policy. For complete records choose `integer()` for ordinary counts, `int64()` or `uint64()` for full-width integers and `decimal(10, 2)` for fixed-point amounts. `json(Model)` represents large integers and decimals as strings. See [Exact values](values.md) for executable examples of input, output, JSON Schema and comparison.

## Generate and verify

The default `codecs: true` enables [Swift Codable](../examples/profile/native/main.swift), [Kotlin serialization](../examples/profile/native/Main.kt) and [Rust serde](../examples/profile/native/main.rs). The libraries bring `kotlinx-serialization-json` and `serde_json` with them. The Rust one also enables [float_roundtrip](https://docs.rs/crate/serde_json/latest/features#float_roundtrip), which `number()` needs. If you choose `rustCrate: null` and include `models.rs` as a module, copy the `mofu-schema` line of a [generated manifest](../examples/receipt/generated/Cargo.toml) into your own. Use a different `rustCrate` name for each generated package in one project. All validation runs on device. The [JSON Schema projection](../examples/workshop/generated/Workshop.schema.json) describes structure, while Mofu checks annotated rules such as comparisons.

Run `npm run generate` in the checkout to refresh Profile, Workshop and Receipt. `npm run check` detects stale, missing or obsolete output. `npm test` covers TypeScript, interoperability and CLI behavior. `npm run verify` also compiles and runs Swift, Kotlin/JVM and Rust against the [shared cases](../tests/vectors.ts). `npm run verify:interop` adds a separate [SQLite and Protobuf experiment](../experiments/interop/README.md). Native tests need Swift 6.1 or later, Gradle, a JDK and Rust with Cargo. The optional [editor tests](editors.md) exercise browsers, an iOS simulator and an Android emulator.
