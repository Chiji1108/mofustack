# Preserve precision

Choose an integer, a fixed-scale decimal, or an instant by the information that must survive a round trip.

## Use the full range of an ID [#integers]

```ts
import { integer, uint64, json, toSafeNumber } from '@mofustack/schema'

const Seats = integer().nonnegative()
const Id = uint64()
const id = json(Id).decode('18446744073709551615')
console.log(typeof id) // bigint
console.log(Seats.safeParse(2 ** 53).success) // false
```

`integer()` uses JavaScript safe integers. `uint64()` uses a `bigint` in TypeScript and a decimal string in JSON. `toSafeNumber(id)` throws a `RangeError` for this ID. Once a driver rounds a JSON number, converting it to `bigint` cannot restore the missing digits.

## Keep an amount exact [#decimal]

```ts
import { decimal, roundDecimal, unscaled } from '@mofustack/schema'

const Price = decimal(10, 2).min('0')
console.log(Price.parse('1.0')) // 1.00
console.log(Price.safeParse('1.005').success) // false
console.log(roundDecimal('1.005', Price, 'halfEven')) // 1.00
console.log(roundDecimal('1.005', Price, 'halfAway')) // 1.01
console.log(unscaled(Price.parse('12.50'))) // 1250n
```

The first argument sets the total precision and the second sets the scale. Extra zeroes are safe to remove. Extra nonzero digits require an explicit rounding rule. Store the currency separately. A scale of two suits some currencies and does not describe every currency.

## Preserve an instant [#time]

```ts
import { instant, epochNanoseconds, toDate } from '@mofustack/schema'

const Stamp = instant()
const before = Stamp.parse('1970-01-01T08:59:59.999999999+09:00')
console.log(before) // 1969-12-31T23:59:59.999999999Z
console.log(epochNanoseconds(before)) // -1n
console.log(toDate(before, { precision: 'floor' }).getTime()) // -1
```

`instant` writes UTC with nine fractional digits. The original offset is discarded. `toDate(before)` would throw because `Date` stores milliseconds. The example opts into rounding toward the past. For a weekly meeting, store a local date, time, and named time zone instead. Your app resolves daylight saving time.

## Use floating point for measurements [#binary]

`number()` accepts finite binary64 values. It treats both signs of zero as equal and rejects NaN and infinity. `0.1 + 0.2` differs from `0.3`. See [type mappings](/docs/types) or [try the conversions](/playground?tab=values).
