# Start a form

Turn a model into a text-friendly parser. Keep incomplete input available to the screen until the user confirms it.

## Add Forms [#add]

Try the [live ticket form](/playground?tab=forms). In a local project, continue from the shell in [Get started](/docs/start#local) with the Schema archive already installed.

```bash
npm pack --offline --silent "$root/packages/forms"
npm install --offline ./mofustack-forms-*.tgz
```

## Choose the input controls [#declare]

```ts
import { form } from '@mofustack/forms'
import { object, text, integer, decimal, type Input, type Infer } from '@mofustack/schema'

export const Ticket = object({
  title: text().nonempty(),
  count: integer().min(1).max(50),
  price: decimal(10, 2).min('0'),
})
export const TicketForm = form(Ticket)
type Draft = Input<typeof TicketForm>
type Ticket = Infer<typeof Ticket>
```

`form(Ticket)` selects numeric fields and instants for text input. To choose a subset, pass their names as in `form(Ticket, "count")`. The model still expects a number for `count`.

## Parse the submission [#parse]

```ts
const draft: Draft = { title: 'Print club', count: '0032', price: '12.5' }
const saved: Ticket = TicketForm.parse(draft)
console.log(saved.count, saved.price) // 32 12.50
console.log(TicketForm.fields.count.validate('-')[0]?.code) // type.integer
```

If your UI already owns the draft, pass `TicketForm` to a [Standard Schema](https://standardschema.dev/schema) integration. Call `safeParse` on submit to obtain the typed result. For text conversion without editor state, `textInput(Ticket, "count")` is available from `@mofustack/schema/input`.

## Choose a blank value [#blank]

For a numeric text control, an empty string means missing on an optional field, null on a required nullable field, and `required` otherwise. A field with a default, or one that allows both omission and null, cannot be selected for this conversion. Keep its model type and provide a separate action for clearing the value.
