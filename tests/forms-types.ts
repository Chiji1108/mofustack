import { form } from '@mofustack/forms'
import { boolean, decimal, integer, object, orderBy, text, type Infer, type Input } from '@mofustack/schema'
import { textInput } from '@mofustack/schema/input'
import { Event, EventForm } from '../examples/workshop/mofu.forms.ts'
import { Receipt, ReceiptForm } from '../examples/receipt/mofu.forms.ts'

declare const item: Receipt
declare const saved: Event
const Capacity = form(Event, 'capacity')
const Selected = form(Receipt, 'price')
const input = textInput(Receipt, 'balance', 'price')
const price: string = Selected.from(item).price
const balance: bigint = Selected.from(item).balance
const raw: string = input.from(item).balance
const controls = ReceiptForm.edit(item)
const asText: string = controls.draft.sequence
const ageLabel: string = controls.field('seats').value
const ok = controls.set('memo', null).set('paid', false).set('balance', '-').touch('balance')
const omitted = ok.unset('memo')
void omitted
// @ts-expect-error A required property must never disappear
ok.unset('title')
// @ts-expect-error Text controls are always present in the editor.
ok.unset('seats')
const by = orderBy(Receipt, 'reference')
const title = EventForm.edit(saved).field('title')
const updated = Capacity.edit(saved).set('capacity', '0032').commit()
const value: Event | undefined = updated.saved
const keys: readonly (keyof Receipt)[] | undefined = ok.changedFields
const state = updated.result
if (state.success) {
  const seats: number = state.data.capacity
  void seats
}
void [price, balance, raw, asText, ageLabel, by, title, value, keys]

// @ts-expect-error The automatic form selects numbers as text
controls.set('sequence', 12n)
// @ts-expect-error A boolean is not an editable string
controls.set('paid', 'yes')
// @ts-expect-error Explicit undefined is never a value
controls.set('memo', undefined)
// @ts-expect-error Nonexistent name
controls.touch('unknown')
// @ts-expect-error Explicit selections skip the other numbers
Selected.edit(item).set('seats', '4')
// @ts-expect-error The schema has no UI surface
Event.form('capacity')
// @ts-expect-error Numeric placeholders are not strings in the persisted model
EventForm.edit({ ...saved, capacity: '12' })
// @ts-expect-error Edit via set or update
updated.draft.capacity = '-'

const Price = object({
  title: text(), active: boolean().default(false), amount: decimal(9, 2),
  count: integer().optional(), limit: integer().nullable().optional(), score: integer().default(5),
})
const Editor = form(Price)
const seed: Input<typeof Editor> = { title: '', amount: '0', score: 3, limit: null }
const initial = Editor.create(seed)
const count: string = initial.draft.count
// @ts-expect-error A blank optional text control means omission
initial.unset('count')
const score: number | undefined = initial.draft.score
const limit: number | undefined | null = initial.draft.limit
const typed: Infer<typeof Price> = Editor.parse(seed)
const name: string = form(object({ name: text() })).create({ name: '' }).field('name').value
void [count, score, limit, typed, name]
