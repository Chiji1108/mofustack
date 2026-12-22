# モデルを再利用する

フィールドを共有し、必要な項目を取り出して、種類ごとに異なるデータをタグ付きの型で表します。

## 共通部分に名前を付ける [#compose]

```ts
import { array, email, object, text, uuid, variant } from '@mofustack/schema'

export const SpeakerId = uuid().brand('SpeakerId')
export const Speaker = object({
  id: SpeakerId,
  name: text().nonempty(),
  email: email(),
})

export const Session = object({
  title: text().nonempty(),
  speakers: array(Speaker).min(1),
})
```

ブランドを付けると異なる種類の ID を渡したときに型エラーになります。外から受け取った文字列は最初に検証してください。共通モデルを一度だけエクスポートすると、生成器は名前で参照できます。

## 表示用と更新用に分ける [#derive]

```ts
const Badge = Speaker.pick('name').extend({ room: text() })
const PublicSpeaker = Speaker.omit('email')
const Change = Speaker.omit('id').partial()
const label = Badge.create({ name: 'Ema', room: 'A' })
console.log(label.room) // A
```

元の宣言は変わりません。`extend` では新しい名前のフィールドを追加できます。`partial` は直下のフィールドを省略可能にし、既定値を外します。[部分更新](/docs/updates)を完全なレコードに適用してから保存します。

## タグで形を切り替える [#variant]

```ts
const Venue = variant('kind', {
  studio: object({ room: text().nonempty() }),
  online: object({ meetingId: text() }),
})

const venue = Venue.create({ kind: 'studio', room: 'West' })
if (venue.kind === 'studio') console.log(venue.room) // West
```

各分岐には固有のフィールドを書きます。`kind` は共通のタグなので、分岐の宣言からは外します。Swift と Rust では enum、Kotlin では sealed interface が生成されます。

## 入れ子のエラーを探す [#nested]

```ts
const issues = Session.validate({
  title: 'Print club',
  speakers: [{ id: 'dcb5f442-705a-4eaa-9786-e18f08344ab9', name: '', email: 'a@example.org' }],
})
console.log(issues[0]?.path) // ["speakers", 0, "name"]
```

[入れ子の例](/playground?example=workshop&view=validate)で登壇者のメールアドレスをキーごと削除すると、同じ添字に `required` が返ります。
