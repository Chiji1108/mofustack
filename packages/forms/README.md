# Mofu Forms

Keep unfinished input on screen while the saved model stays valid. This local preview depends only on `@mofustack/schema`. Add the Forms archive to a project using that package. Use the framework of your choice.

## Edit a model

```ts
import { form } from '@mofustack/forms'
import { diff, integer, object, text, type Input } from '@mofustack/schema'

const Ticket = object({
  title: text().nonempty(),
  seats: integer().min(1).max(100),
})
const TicketForm = form(Ticket)
type Draft = Input<typeof TicketForm> // { title: string, seats: string }

const ticket = Ticket.create({ title: 'Print club', seats: 12 })
const typing = TicketForm.edit(ticket).set('seats', '-')
const issue = typing.touch('seats').field('seats').error
// typing.draft.seats is '-', issue?.code is 'type.integer'

const submitted = typing.set('seats', '0032')
const candidate = submitted.result
if (!candidate.success) throw candidate.error
const patch = diff(Ticket.partial(), ticket, candidate.data)
// patch is { seats: 32 }
const accepted = submitted.commit()
// accepted.saved?.seats is 32 and accepted.draft.seats is '32'
```

Each operation returns the next state. Use `reset()` to discard changes. To create a new record, start with `TicketForm.create({ title: '', seats: '' })`. Use `changedFields` for semantic differences and `isDirty` for raw editing differences.

For an asynchronous write, submit `candidate.data` or the patch first. On success apply `current.commit(submitted)` to the latest state. On failure use `current.report(issues, submitted)`. Serialize writes to the same record.

## Bring your own state

```ts
const draft: Draft = { title: 'Print club', seats: '0012' }
const checked = TicketForm.parse(draft)
// checked.seats is 12
```

`TicketForm` also works as a Standard Schema v1 validator. The underlying `Ticket` still requires a numeric seat count. The checkout includes examples for React, SwiftUI, Compose and Rust in `docs/editors.md`.

## License

MIT.
