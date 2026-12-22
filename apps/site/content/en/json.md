# Convert JSON

Choose a decoder for new input or for a complete record. Keep exact numbers in their wire format until decoding.

## Decode a document [#decode]

```ts
import { json, object, decimal, uint64, integer } from '@mofustack/schema'

const Order = object({
  id: uint64(),
  total: decimal(12, 2),
  items: integer().positive().default(1),
})
const incoming = json(Order)
const order = incoming.parse('{"id":"9007199254740993","total":"12.5"}')
console.log(order.id) // 9007199254740993n
console.log(order.total) // 12.50
```

`parse` accepts JSON text. If the network library has already parsed the text, call `decode` on its result. `safeParse` and `safeDecode` return a result object. Use `incoming.decoder` as a Standard Schema validator for JSON values.

## Read a saved record [#restore]

```ts
const stored = json(Order.output)
const document = stored.stringify(order)
const restored = stored.parse(document)
console.log(restored.items) // 1
console.log(stored.safeDecode({ id: '1', total: '12.50' }).success) // false
```

`stringify` validates the output and produces text. `encode` returns JSON-compatible values. Both require all output keys. Reading with `Order.output` also requires `items`, so a missing value cannot silently change an existing order.

## Describe the wire format [#schema]

```ts
const forClients = incoming.schema.input()
const forStorage = stored.schema.output()
```

The projections use JSON Schema Draft 2020-12. A generic validator may ignore formats or Mofu extensions. Use the model to check comparisons and precise conversions. See [Schema IR](/docs/ir).

## Convert a value for your app [#custom]

```ts
import { codec, fromUnscaled, unscaled } from '@mofustack/schema'

const Cents = codec(decimal(10, 2), {
  decode: value => ({ cents: unscaled(value) }),
  encode: amount => fromUnscaled(amount.cents, 10, 2),
  equals: (a, b) => a.cents === b.cents,
})
console.log(Cents.decode('12.5').cents) // 1250n
```

A codec checks the reverse conversion. If it cannot recover the original meaning, it reports `codec.lossy`. Keep custom codecs outside exported declarations.
