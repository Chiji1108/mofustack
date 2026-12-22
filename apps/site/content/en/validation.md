# Validate input

Validate one field as the user types. Check the entire record before saving so related fields agree.

## Check a field [#field]

```ts
import { date, integer, object } from '@mofustack/schema'

const Booking = object({
  seats: integer().positive(),
  start: date(),
  end: date(),
}).compare('end', '>=', 'start')

const [issue] = Booking.fields.seats.validate(0)
console.log(issue?.path, issue?.code) // ["seats"] integer.minimum
```

`fields.seats` addresses issues to `seats`. The same schema at `shape.seats` works on its own and returns a root path of `[]`. A field check cannot see a second field.

## Check relationships [#record]

```ts
const result = Booking.safeParse({
  seats: 3, start: '2028-03-11', end: '2028-03-10',
})
if (!result.success) {
  const errors = Booking.fields.end.issuesIn(result.error.issues)
  console.log(errors[0]?.code) // compare.gte
}
```

`compare` assigns the error to the left operand. Change the date to March 11 and the check passes. If either date is invalid, fix that field first. An unrelated seat error does not suppress the comparison.

## Add a local rule [#custom]

```ts
const SmallRoom = Booking.refine(
  value => value.seats <= 8,
  Booking.fields.seats.issue('app.room', 'This room seats eight.'),
)

const errors = SmallRoom.validate({
  seats: 9, start: '2028-03-11', end: '2028-03-12',
})
console.log(errors[0]?.code) // app.room
```

A synchronous predicate runs after the model passes. Export `Booking` to generate code. Keep `SmallRoom` local. A JavaScript function cannot travel in [Schema IR](/docs/ir).

## Use Standard Schema [#standard]

Models and parsers implement [Standard Schema v1](https://standardschema.dev/schema). Pass the model directly to compatible tools. For a form that receives digits as text, use [Mofu Forms](/docs/forms) to supply the right input type.
