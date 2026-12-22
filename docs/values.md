# Exact values in TypeScript

[Quick start](quickstart.md) · [型ごとの保証](types.md) · [Receipt](../examples/receipt) · [SQLite and Protobuf lab](../experiments/interop/README.md)

Keep counts as ordinary numbers. Choose a wider integer for a database identifier, a fixed scale for money and an instant for a point on the timeline. The declaration describes what a value means. The JSON adapter supplies its external spelling.

## Define the model

```ts
import assert from 'node:assert/strict'
import {
  bytes, decimal, instant, integer, json, object, text, time, uint64,
  type Infer, type Input, type JsonInput, type JsonOutput,
} from '@mofustack/schema'

const Order = object({
  id: uint64(),
  quantity: integer().positive().default(1),
  price: decimal(10, 2).min('0'),
  opens: time(),
  placedAt: instant(),
  ticket: bytes().max(4096),
  memo: text().nullable().optional(),
})
type Order = Infer<typeof Order>

const input: Input<typeof Order> = {
  id: 18446744073709551615n,
  price: '0012.5',
  opens: '09:00',
  placedAt: '2028-03-01T08:00:00.123456789+09:00',
  ticket: Uint8Array.of(0, 255),
}
const order: Order = Order.create(input)
assert.equal(order.quantity, 1)
assert.equal(order.price, '12.50')
assert.equal(order.placedAt, '2028-02-29T23:00:00.123456789Z')
```

`Order.create({...})` also works inline. It accepts the input type and returns the output type with `quantity` filled in. `Order.parse` accepts unknown data and performs the same validation.

A price in this example always uses the same currency. Store a currency code alongside the amount if the unit varies. The number of fractional digits is part of the type. Pick a scale that matches the application.

## Start with exact defaults

```ts
import { int64 } from '@mofustack/schema'

const Wallet = object({
  balance: int64().default(0n),
  fee: decimal(10, 2).min('0').default('0'),
  points: uint64().nullable().default(0n),
})
const wallet = Wallet.create({})
assert.equal(wallet.fee, '0.00')
assert.equal(wallet.balance, 0n)
assert.deepEqual(json(Wallet).encode(wallet), { balance: '0', fee: '0.00', points: '0' })

const WalletPatch = Wallet.partial()
assert.deepEqual(WalletPatch.create({}), {})
assert.equal(WalletPatch.applyTo(wallet, { points: null }).points, null)
assert.equal(Wallet.shape.fee.fallback, '0.00')
```

Defaults are immutable values checked when the schema is declared. They apply only to absent keys. A patch never introduces the initial values again. Store complete outputs so changing a default later does not reinterpret an earlier record.

## Read a saved record

`Wallet.create({})` initializes a wallet. A missing balance on a previously saved wallet could indicate data loss. Use `Wallet.output` to require all materialized defaults, including those in nested objects. It implements Standard Schema. Ordinary optional keys may still be absent.

```ts
const stored = json(Wallet.output)
const archived = stored.stringify(wallet)
assert.deepEqual(stored.parse(archived), wallet)
assert.deepEqual(Wallet.output.parse(wallet), wallet)
const damaged = stored.safeDecode({ fee: '0.00', points: null })
assert(!damaged.success)
assert.deepEqual(damaged.error.issues.map(i => i.path), [['balance']])
```

The input spellings of individual values are unchanged. For example, `'1.5'` still reads as `'1.50'`. The stricter rule concerns which keys must be present. Keep exporting the original model from the schema file. The [native JSON readers](types.md#保存済みの値を復元する) support both modes.

## Cross a JSON boundary

```ts
const wire = json(Order)
const body = wire.stringify(order)       // JSON document
assert.deepEqual(wire.parse(body), order)

const outgoing: JsonOutput<typeof Order> = wire.encode(order) // plain object
assert.equal(outgoing.id, '18446744073709551615')
assert.equal(outgoing.ticket, 'AP8=')
const incoming: JsonInput<typeof Order> = { ...outgoing, price: '12.500' }
assert.deepEqual(wire.decode(incoming), order)

const invalid = wire.safeDecode({ ...incoming, id: 1, price: '12.501' })
assert(!invalid.success)
assert.deepEqual(invalid.error.issues.map(i => [i.path, i.code]), [
  [['id'], 'type.text'], [['price'], 'decimal.scale'],
])
assert.equal(wire.schema.input().type, 'object')
assert.equal(wire.schema.output({ target: 'draft-07' }).type, 'object')
```

For a parsed HTTP request use `wire.safeDecode(await request.json())`. For raw JSON text use `wire.safeParse(await request.text())`. Use `wire.safeEncode(order)` when serialization may fail validation. Keep full-width integers in strings on the wire. A JSON number may have already lost digits by the time the decoder sees it.

`Order` is a [Standard Schema](https://standardschema.dev/schema) for model input. `wire.decoder` is a Standard Schema that accepts JSON-shaped input and returns an Order. `wire` implements [Standard JSON Schema](https://standardschema.dev/json-schema). Its projections describe input and output on the wire. Mofu checks the precise limits and annotations.

## Compare, sort and patch

```ts
import { changedFields, compareValues, diff, orderBy, sameValue } from '@mofustack/schema'

const Update = Order.omit('id').partial()
const same = Update.applyTo(order, { opens: '09:00:00', price: '12.500' })
assert(sameValue(Order, order, same))
const edited = Update.applyTo(same, { memo: null, price: '9.75' })
assert.deepEqual(changedFields(Order, order, edited), ['price', 'memo'])
const patch = diff(Update, order, edited)
assert.deepEqual(patch, { price: '9.75', memo: null })
assert(sameValue(Order, Update.applyTo(order, patch), edited))
assert.throws(() => diff(Update, edited, order), /patch.unset/)
assert.throws(() => diff(Update, order, { ...order, id: 2n }), /patch.excluded/)
assert.equal(compareValues(decimal(10, 2), '12.50', '9.75'), 1)
assert.equal([order, edited].sort(orderBy(Order, 'price'))[0], edited)
assert.deepEqual(json(Update).encode(Update.create({ memo: null })), { memo: null })
```

`diff` builds the smallest top-level update that reproduces the edited meaning. If a field outside the projection changed or an existing key disappeared, it reports the offending fields. The saved memo was absent. `null` explicitly clears it. An omitted patch key leaves it untouched. Defaults apply to new input, including a newly supplied nested object. The comparator accepts parsed records and orders absence before null, then values.

## Make a conversion intentional

```ts
import {
  epochNanoseconds, fromEpochNanoseconds, toDate, fromDate,
  fromUnscaled, unscaled, roundDecimal, toSafeNumber,
} from '@mofustack/schema'

const ns = epochNanoseconds(order.placedAt)
assert.equal(fromEpochNanoseconds(ns), order.placedAt)
assert.throws(() => toDate(order.placedAt), RangeError)
const shown = toDate(order.placedAt, { precision: 'floor' })
assert.equal(fromDate(shown), '2028-02-29T23:00:00.123000000Z')
assert.throws(() => toSafeNumber(order.id), RangeError)

assert.equal(unscaled(order.price), 1250n)
assert.equal(fromUnscaled(1250n, 10, 2), order.price)
const subtotal = roundDecimal('12.555', Order.shape.price, 'halfEven')
assert.equal(subtotal, '12.56') // Decimal<10, 2>, including the declared minimum
assert.equal(roundDecimal('1.005', 2, 'halfEven'), '1.00')
assert.equal(roundDecimal('1.005', 2, 'halfAway'), '1.01')
assert.equal(roundDecimal('-1.019', 2, 'truncate'), '-1.01')
```

Pass a decimal declaration to obtain a validated, typed result. A carry can increase the number of whole digits and fail a bound. Passing the number of places instead gives plain text for an intermediate calculation. A floor on a timestamp always moves toward the past, including before 1970.

## Add a local application type

```ts
import { codec } from '@mofustack/schema'

const Cents = codec(decimal(10, 2), {
  decode: value => ({ cents: unscaled(value) }),
  encode: amount => fromUnscaled(amount.cents, 10, 2),
  equals: (a, b) => a.cents === b.cents,
})
const amount = Cents.decode('12.5')
assert.equal(amount.cents, 1250n)
assert.equal(Cents.encode(amount), '12.50')

const unsafe = codec(uint64(), { decode: n => Number(n), encode: n => BigInt(n) })
const failure = unsafe.safeParse(9007199254740993n)
assert(!failure.success)
assert.equal(failure.error.issues[0]?.code, 'codec.lossy')
```

Use pure synchronous callbacks. Each conversion runs both directions. The schema compares values on the model side. Supply `equals` for application objects whose equality differs from `Object.is`. This detects changes for the value being converted, subject to the equality function and the behavior of the callbacks. Callback failures, range errors and lost round trips have distinct diagnostics. Export the portable declaration to the CLI and keep application callbacks local.

Run `npm test` to compile and execute this page. See the complete [Swift](../examples/receipt/native/main.swift), [Kotlin](../examples/receipt/native/Main.kt) and [Rust](../examples/receipt/native/main.rs) programs for the same operations without JSON.
