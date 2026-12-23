# Errors and messages

Match a stable code and a path in your application. Choose a human-readable message at display time.

## Read the path [#structure]

```ts
import { array, formatIssue, integer, object } from '@mofustack/schema'

const List = object({ rows: array(object({ count: integer().positive() })) })
const [issue] = List.validate({ rows: [{ count: 0 }] })
if (issue) {
  console.log(issue.path) // ["rows", 0, "count"]
  console.log(issue.code) // integer.minimum
  console.log(formatIssue(issue, 'ja'))
}
```

An empty path points to the whole value. Each string names a field. Each number is a zero-based array index. Unknown keys follow declared fields. `limit` holds a numeric constraint. `exactLimit` holds decimal digits for a constraint that may exceed number precision. `expected` lists the allowed values for an invalid enum value or tag.

## Select the message [#translate]

The same issue can display different text. Use `formatIssue(issue, "ja")`, `issue.message(.ja)` in Swift, `issue.message(MofuLocale.JA)` in Kotlin, and `issue.message(MofuLocale::Ja)` in Rust. Use `app.*` codes for [local rules](/docs/validation#custom).

## Built-in codes [#codes]

The following messages come from the current Schema catalog. Braces mark values supplied by the validator.

{{error-catalog}}
