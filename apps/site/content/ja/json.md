# JSON を変換する

新規入力と保存済みデータの読み取りを分けます。精度が必要な数値はデコードするまで文字列で保持します。

## 文書から復元する [#decode]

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

`parse` は JSON テキストを受け取ります。通信ライブラリがパース済みなら、その結果を `decode` に渡します。`safeParse` と `safeDecode` は結果オブジェクトを返します。JSON の値に対する Standard Schema の検証器には `incoming.decoder` を使えます。

## 保存したレコードを読み戻す [#restore]

```ts
const stored = json(Order.output)
const document = stored.stringify(order)
const restored = stored.parse(document)
console.log(restored.items) // 1
console.log(stored.safeDecode({ id: '1', total: '12.50' }).success) // false
```

`stringify` は出力を検証しテキストにします。`encode` は JSON にできる値を返します。いずれも出力の必須キーが必要です。読み取りにも `Order.output` を指定すると `items` の欠落を検出し、既存の注文が意図せず変わるのを防げます。

## 通信形式を記述する [#schema]

```ts
const forClients = incoming.schema.input()
const forStorage = stored.schema.output()
```

JSON Schema Draft 2020-12 を出力します。汎用の検証器では書式や Mofu 固有の拡張が無視される場合があります。比較や精度を伴う変換はモデルで検証します。[Schema IR](/docs/ir) も参照してください。

## アプリ固有の型に変換する [#custom]

```ts
import { codec, fromUnscaled, unscaled } from '@mofustack/schema'

const Cents = codec(decimal(10, 2), {
  decode: value => ({ cents: unscaled(value) }),
  encode: amount => fromUnscaled(amount.cents, 10, 2),
  equals: (a, b) => a.cents === b.cents,
})
console.log(Cents.decode('12.5').cents) // 1250n
```

コーデックは逆変換も検査します。元の意味を復元できない場合は `codec.lossy` を返します。独自のコーデックはコード生成用の宣言の外に置きます。
