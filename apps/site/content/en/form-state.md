# Form state and saving

Track edits, show errors after a field loses focus, and keep typing while a save is in progress.

## Start from a saved value [#edit]

```ts
import { form } from '@mofustack/forms'
import { object, text, integer, diff } from '@mofustack/schema'

const Entry = object({ title: text().nonempty(), count: integer().positive() })
const Update = Entry.partial()
const Edit = form(Entry)
const initial = Edit.edit(Entry.create({ title: 'Print club', count: 12 }))
const typing = initial.set('count', '-').touch('count')
console.log(typing.field('count').error?.code) // type.integer
console.log(typing.saved?.count) // 12
```

The editor returns a new state for every edit. Pass that state to your UI. `issues` is available immediately. `field(key).error` waits for `touch` or a failed commit. Start a new record with `Edit.create({ title: "", count: "" })`.

## Distinguish typed text from a change [#dirty]

```ts
const padded = typing.set('count', '0012')
console.log(padded.isDirty) // true
console.log(padded.changedFields) // []
const submitted = padded.set('count', '15')
const parsed = submitted.result
if (parsed.success && submitted.saved) {
  console.log(diff(Update, submitted.saved, parsed.data)) // { count: 15 }
}
```

`isDirty` compares the raw draft to its baseline. `changedFields` compares validated values and is undefined for invalid input. `result` returns the candidate without committing it.

## Accept a completed save [#save]

```ts
const current = submitted.set('title', 'Paper studio')
const done = current.commit(submitted)
console.log(done.saved?.title) // Print club
console.log(done.draft.title) // Paper studio
console.log(done.reset().draft.count) // 15
```

Capture `submitted` before the request. On success, call `current.commit(submitted)` on the latest state. On failure use `current.report(issues, submitted)`. Serialize saves to the same record. The editor never sends a request itself.

Try editing during a [form preview](/playground?tab=forms) or read about [patch errors](/docs/updates#errors).
