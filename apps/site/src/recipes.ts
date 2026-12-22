// These snippets are highlighted at build time and typechecked and run with the guides.
export const recipes = {
  schema: `import { object, decimal, uint64, json } from '@mofustack/schema'

const Invoice = object({
  id: uint64(),
  amount: decimal(10, 2),
})

const row = json(Invoice).decode({
  id: '18446744073709551615',
  amount: '12.5',
})
console.log(row.id, row.amount) // 18446744073709551615n 12.50`,
  forms: `import { object, integer } from '@mofustack/schema'
import { form } from '@mofustack/forms'

const Order = object({ tickets: integer().min(1).max(50) })
const OrderForm = form(Order)
const saved = Order.create({ tickets: 12 })

const edit = OrderForm.edit(saved).set('tickets', '0012')
console.log(edit.isDirty) // true
console.log(edit.changedFields) // []
console.log(edit.commit().saved?.tickets) // 12`,
}
