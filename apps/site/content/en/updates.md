# Partial updates

Produce a patch that contains only changes in meaning, apply it to a saved record, and validate the result.

## Define what may change [#derive]

```ts
import { object, text, time, diff, sameValue } from '@mofustack/schema'

export const Studio = object({
  id: text(),
  opens: time(),
  note: text().nullable().optional(),
})
export const Update = Studio.omit('id').partial()

const before = Studio.create({ id: 'a', opens: '09:00', note: 'West' })
const after = Studio.create({ ...before, opens: '09:00:00', note: null })
```

`partial` is shallow. A supplied nested object replaces its old value. A missing key leaves its current value alone. An explicit `null` clears a nullable field. An empty string is still a string.

## Compare and apply [#diff]

```ts
const patch = diff(Update, before, after)
console.log(patch) // { note: null }
const result = Update.applyTo(before, patch)
console.log(result.opens) // 09:00
console.log(sameValue(Studio, result, after)) // true
```

Adding seconds did not change the opening time. Only the note needs a write. `applyTo` checks the final record, including comparisons with fields that stayed the same.

## Handle changes a patch cannot express [#errors]

Changing `id` gives `patch.excluded`. Removing the `note` key from `after` gives `patch.unset`. Omitting it in a patch would mean “keep the note”. Use `null` to clear it, or define a separate deletion operation if the key must disappear.

See [form state](/docs/form-state) for converting a saved edit into a patch. Conflict resolution between devices remains outside the schema.
