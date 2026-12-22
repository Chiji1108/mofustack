# Introduction

MofuStack lets you define a model in TypeScript and apply its rules in TypeScript, Swift, Kotlin, and Rust.

## One declaration, four clients [#model]

A profile needs a name, exactly one emoji, and an optional birthday. The web editor and the iOS app need to agree on what counts as one emoji.

```ts
import { object, text, emoji, date, type Infer } from '@mofustack/schema'

export const Profile = object({
  name: text().nonempty(),
  avatar: emoji().default('🐾'),
  birthday: date().optional(),
})

export type Profile = Infer<typeof Profile>
```

Open the [Profile playground](/playground?example=profile&view=validate). Set `avatar` to `"🇯🇵"`, then try `"🐾🐾"`. The flag passes. The pair of paws returns `format.emoji` at `["avatar"]`. Remove the key to get the default.

## Choose the parts you need [#choice]

- [Mofu Schema](/schema) infers your types, validates values, and converts JSON. It has no runtime dependencies. A TypeScript app can stop here.
- [Mofu Forms](/forms) keeps drafts separate from saved values. It only depends on Schema. Use it with your own UI.
- [Code generation](/docs/generate) creates native models, field validators, and optional JSON support. The generated code runs without a JavaScript engine.

## When the shared rules help [#tradeoffs]

If you already use a TypeScript validator, the key decision is where the rules need to run. Mofu gives each client the same error paths and codes. A form can check a field while the user edits it, before a JSON request exists.

This has a cost. A generator can only translate portable rules. Keep custom JavaScript checks in your application. Compare the [measured size and behavior](/benchmarks) for a small profile.

## Preview status [#status]

Schema, Forms, and the CLI are in development. The packages are unpublished. [Get started in the browser](/docs/start) without an account. [Mofu ORM](/orm) and [Mofu Sync](/sync) are planned projects.
