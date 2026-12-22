# フォームの状態と保存

編集内容を追跡し、フォーカスが外れたらエラーを表示します。保存を待つ間も入力を続けられます。

## 保存済みの値から始める [#edit]

```ts
import { form } from '@mofustack/forms'
import { object, text, integer, diff } from '@mofustack/schema'

const Entry = object({ title: text().nonempty(), count: integer().positive() })
const Update = Entry.partial()
const Edit = form(Entry)
const initial = Edit.edit(Entry.create({ title: 'Print club', count: 12 }))
const typing = initial.set('count', '-').touch('count')
console.log(typing.field('count').error?.code) // type.integer
console.log(typing.saved?.count) // 12
```

各操作は新しい状態を返します。返り値を画面の状態に反映します。`issues` はすぐに読めます。`field(key).error` は `touch` または確定失敗後に表示用のエラーを返します。新規作成には `Edit.create({ title: "", count: "" })` を使います。

## 入力と変更を区別する [#dirty]

```ts
const padded = typing.set('count', '0012')
console.log(padded.isDirty) // true
console.log(padded.changedFields) // []
const submitted = padded.set('count', '15')
const parsed = submitted.result
if (parsed.success && submitted.saved) {
  console.log(diff(Update, submitted.saved, parsed.data)) // { count: 15 }
}
```

`isDirty` は入力そのものを編集開始時と比較します。`changedFields` は検証後の値を比べ、入力が無効なときは undefined になります。`result` は確定前の候補を返します。

## 保存完了を反映する [#save]

```ts
const current = submitted.set('title', 'Paper studio')
const done = current.commit(submitted)
console.log(done.saved?.title) // Print club
console.log(done.draft.title) // Paper studio
console.log(done.reset().draft.count) // 15
```

送信時の状態を `submitted` に残します。成功時には最新の状態に `current.commit(submitted)`、失敗時には `current.report(issues, submitted)` を適用します。同じレコードへの保存は順番に行います。エディターが通信を行うことはありません。

[フォームのプレビュー](/playground?tab=forms)と[部分更新のエラー](/docs/updates#errors)も参照してください。
