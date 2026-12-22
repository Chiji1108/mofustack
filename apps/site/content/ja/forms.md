# フォームを作る

モデルから入力用のパーサーを作ります。確定するまで、入力途中の文字列をそのまま表示できます。

## Forms を追加する [#add]

[チケットのフォーム](/playground?tab=forms)で操作できます。手元で使う場合は、[ローカル導入](/docs/start#local)で Schema をインストールしたシェルで次を実行します。

```bash
npm pack --offline --silent "$root/packages/forms"
npm install --offline ./mofustack-forms-*.tgz
```

## 入力欄の型を決める [#declare]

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

`form(Ticket)` は数値や時点の欄をテキスト入力にします。一部だけに適用する場合は `form(Ticket, "count")` のように名前を指定します。モデル本体の `count` は数値のままです。

## 送信する値を作る [#parse]

```ts
const draft: Draft = { title: 'Print club', count: '0032', price: '12.5' }
const saved: Ticket = TicketForm.parse(draft)
console.log(saved.count, saved.price) // 32 12.50
console.log(TicketForm.fields.count.validate('-')[0]?.code) // type.integer
```

画面側で下書きを管理する場合は `TicketForm` を [Standard Schema](https://standardschema.dev/schema) 対応のライブラリに渡せます。送信時には `safeParse` で型付きの結果を取得します。入力の変換だけなら `@mofustack/schema/input` の `textInput(Ticket, "count")` を使えます。

## 空欄の扱いを決める [#blank]

数値のテキスト入力が空なら、省略可能な項目では省略、必須で nullable の項目では null、それ以外では `required` です。既定値がある項目や、省略可能かつ nullable な項目は、この変換の対象にできません。モデルの型を保ち、明示的に値を消す操作を別に用意します。
