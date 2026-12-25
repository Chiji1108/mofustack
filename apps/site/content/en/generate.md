# Generate native code

Generate a model and a draft for editing the seating capacity of an event. Use them in three native applications.

## Add the CLI [#cli]

Use the [Playground](/playground?example=event&view=swift) to read the generated files without installing anything. If you have a source checkout, continue in the app from [Get started](/docs/start#local). Add [Forms](/docs/forms#add) first. Then run the following commands in the same shell.

```bash
npm pack --offline --silent "$root/packages/cli"
npm install -D --offline ./mofustack-cli-*.tgz
```

## Create mofu.schema.ts [#model]

Export each model and form by name. The CLI imports the declaration and config into Node.js. Use trusted local files. A declaration split across files can import `order.ts` as `./order` or `./order.js`. The browser editor accepts a smaller declaration syntax and never runs arbitrary JavaScript.

```ts
import { form } from '@mofustack/forms'
import { integer, object, text } from '@mofustack/schema'

export const Event = object({
  title: text().nonempty(),
  capacity: integer().min(1).max(200),
})
export const EventForm = form(Event)
```

## Create mofu.config.ts [#config]

This configuration generates models and validators without JSON support. The examples below use these settings.

```ts
import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
  codecs: false,
})
```

## Generate and check the files [#run]

```bash
npm exec --offline -- mofu generate
npm exec --offline -- mofu generate --check
```

Open `generated/`. Follow the [Swift](/docs/swift), [Kotlin](/docs/kotlin), or [Rust](/docs/rust) guide. Each file holds only the models you declared. What they share, such as the issue type and the checks behind `email()`, comes from one Mofu Schema library for each language. Give the library the version of the CLI that generated the files. The second line of each file names both.

The directory also includes `schema.ir.json`, `Event.schema.json`, and a manifest. Keep the manifest with the generated files. The second command fails on missing, stale, or obsolete output and leaves the files untouched.

## Validate an edit [#try]

Enter a single minus sign and check the error. Then enter `0032` and save the number `32`. Switch tabs to compare the three implementations.

{{native-examples}}

## Generator options [#options]

| Option | Default | Purpose |
| --- | --- | --- |
| `schema` | `mofu.schema.ts` | A module or a verified `.ir.json` file |
| `outDir` | `generated` | Resolved relative to the config file |
| `targets` | All four | Select languages and JSON Schema. An empty list emits IR only. |
| `codecs` | `true` | Generate native JSON support |
| `ordering` | `false` | Add comparators for scalar fields |
| `kotlinPackage` | `dev.mofustack.generated` | Kotlin package name |
| `rustCrate` | `mofu-models` | Set to `null` to omit Cargo.toml |

For a fresh project, `mofu init` creates a Profile declaration and config. It refuses to replace files that already exist.
