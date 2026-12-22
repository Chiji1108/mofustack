# Mofu Schema

Define a model in TypeScript, validate unknown input and exchange ordinary JSON. This package has no runtime dependencies. TypeScript apps can use it without code generation.

This is a local preview. After building the checkout, install the local `@mofustack/schema` archive in an ESM project. Enable `strict` and `exactOptionalPropertyTypes` in TypeScript.

## Create a value

```ts
import { decimal, emoji, integer, json, object, text, uint64, type Infer } from '@mofustack/schema'

export const Order = object({
  id: uint64(),
  item: text().trimmed().nonempty(),
  icon: emoji(),
  quantity: integer().positive().default(1),
  price: decimal(10, 2).min('0'),
  memo: text().nullable().optional(),
})
export type Order = Infer<typeof Order>

const order = Order.create({
  id: 18446744073709551615n,
  item: 'Paper',
  icon: '🇯🇵',
  price: '12.5',
})
// order.quantity is 1 and order.price is '12.50'
```

`create` checks typed input. Use `parse` for unknown input, `safeParse` for a result you can branch on, or `validate` for an array of issues. The model and its individual field parsers support Standard Schema v1.

```ts
const [problem] = Order.fields.icon.validate('🐾🐾')
// problem.path is ['icon'] and problem.code is 'format.emoji'

const archive = json(Order.output)
const body = archive.stringify(order)
const restored = archive.parse(body)
// restored.id is a bigint. The JSON document contains its exact decimal digits as a string.
```

`json(Order)` reads new input and supplies missing defaults. `json(Order.output)` requires the quantity to be present in a saved order. Both preserve the difference between an absent memo, `null` and an empty string. Use `decode` and `encode` for already parsed JSON values.

`emoji()` accepts one fully qualified Unicode Emoji 18.0 sequence. To also accept spellings such as `❤`, use `emoji({ allowUnqualified: true })`. Both modes reject isolated components and multiple emoji. The data license is included in `UNICODE-LICENSE.txt`.

For raw form inputs, add `@mofustack/forms`. To generate Swift, Kotlin and Rust code, add `@mofustack/cli` as a development dependency. The checkout includes the full guide in `docs/quickstart.md`.

## License

MIT. The emoji data is covered by the Unicode License v3 in `UNICODE-LICENSE.txt`.
