# 入力を検証する

編集中はひとつのフィールドを検証し、保存前には項目同士の関係も含めてレコード全体を確認します。

## 項目単位で確認する [#field]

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

`fields.seats` のエラーパスは `seats` から始まります。`shape.seats` は単独のスキーマとして使え、ルートのパスは `[]` になります。項目単位の検査からは他の値は見えません。

## 項目間の関係を検証する [#record]

```ts
const result = Booking.safeParse({
  seats: 3, start: '2028-03-11', end: '2028-03-10',
})
if (!result.success) {
  const errors = Booking.fields.end.issuesIn(result.error.issues)
  console.log(errors[0]?.code) // compare.gte
}
```

`compare` は左辺にエラーを付けます。終了日を3月11日に直すと検証に通ります。日付自体が無効な場合は先にその日付を直します。座席数に違反があっても、日付の比較は行われます。

## アプリ固有の検査を加える [#custom]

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

同期関数はモデルの検証に通った後に実行されます。コード生成には `Booking` をエクスポートし、`SmallRoom` はアプリ内で使います。JavaScript 関数は [Schema IR](/docs/ir) に含められません。

## Standard Schema と組み合わせる [#standard]

モデルとパーサーは [Standard Schema v1](https://standardschema.dev/schema) に対応しています。対応ツールにはモデルをそのまま渡せます。数字を文字列で受け取るフォームには [Mofu Forms](/docs/forms) を使います。
