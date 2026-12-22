# Define a schema

Use one declaration for editor completions, input types, and runtime checks.

## Declare the fields [#declare]

```ts
import { integer, object, text, type Infer, type Input } from '@mofustack/schema'

const Profile = object({
  name: text().trimmed().nonempty(),
  age: integer().min(0).max(150).optional(),
  bio: text().max(500).nullable(),
  visits: integer().nonnegative().default(0),
})

type NewProfile = Input<typeof Profile>
type Profile = Infer<typeof Profile>
```

`Input` describes what you may supply. `Infer` describes the result. In `NewProfile`, `visits` can be absent. In `Profile`, `visits` is a number. Type aliases and values can share a name.

## Decide what a missing key means [#presence]

| Declaration | Key absent | Value is `null` |
| --- | --- | --- |
| `text()` | Error | Error |
| `text().optional()` | Absent | Error |
| `text().nullable()` | Error | Keep null |
| `text().nullable().optional()` | Absent | Keep null |
| `text().default("Ada")` | Use `"Ada"` | Error |

An explicit `undefined` fails validation. Empty text, `0`, and `false` are present values. Unknown keys fail with `unknown_key`.

## Create and restore a profile [#create]

```ts
const input: NewProfile = { name: 'Ada', bio: null }
const saved: Profile = Profile.create(input)
console.log(saved.visits) // 0
console.log(Profile.output.safeParse(input).success) // false
```

Use `create` when you know the input type. Use `parse` or `safeParse` for external data. A complete saved model must already have its defaults. `Profile.output` detects a lost field before a new default can change the record.

See [validation](/docs/validation) for field checks and [JSON conversion](/docs/json) for wire data.
