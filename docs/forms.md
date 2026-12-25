# Mofu Forms

[画面で試す](editors.md) · [ローカル導入](quickstart.md#use-the-local-packages) · [実装](../packages/forms/src) · [編集テスト](../tests/forms.test.ts)

数値や金額を編集中、`-` や `12.` は有用な入力です。`@mofustack/forms` はそのまま表示できる下書きと、保存できる型付きの値を分けます。依存は `@mofustack/schema` だけです。

## 最短の使い方

```ts
import assert from 'node:assert/strict'
import { form } from '@mofustack/forms'
import { decimal, integer, object, text, type Infer, type Input } from '@mofustack/schema'

export const Ticket = object({
  title: text().nonempty(),
  count: integer().min(1).max(200),
  price: decimal(10, 2).min('0'),
  notes: text().nullable().optional(),
})
export const TicketForm = form(Ticket)
type Ticket = Infer<typeof Ticket>
type Draft = Input<typeof TicketForm>

const input: Draft = { title: 'Print Club', count: '0012', price: '12.5' }
const ticket: Ticket = TicketForm.parse(input)
assert.deepEqual(ticket, { title: 'Print Club', count: 12, price: '12.50' })
assert.equal(TicketForm.fields.count.validate('-')[0]?.code, 'type.integer')
```

既存のフォームライブラリには `TicketForm` を [Standard Schema](https://standardschema.dev/schema) として渡せます。[TanStack Form のテスト](../tests/workshop.test.ts) では、入力は文字列のまま維持して保存時に `parse` しています。状態を UI 側で管理する場合はここまでで十分です。

## 編集状態も使う

```ts
const initial = TicketForm.edit(ticket)
const typing = initial.set('count', '-')
assert.equal(typing.draft.count, '-')
assert.equal(typing.field('count').error, undefined)
assert.equal(typing.touch('count').field('count').error?.code, 'type.integer')
assert.equal(typing.commit().status, 'invalid')
assert.equal(typing.saved?.count, 12)
assert.equal(typing.changedFields, undefined)

const padded = typing.set('count', '0012')
assert(padded.isDirty)
assert.deepEqual(padded.changedFields, [])
const changed = padded.set('price', '13').set('notes', null)
assert.deepEqual(changed.changedFields, ['price', 'notes'])
const accepted = changed.commit()
assert.equal(accepted.saved?.price, '13.00')
assert.equal(accepted.draft.count, '12')
assert(!accepted.isDirty)
assert.deepEqual(accepted.unset('notes').reset().draft, accepted.draft)

const fresh = TicketForm.create({ title: '', count: '', price: '' })
assert.equal(fresh.saved, undefined)
assert.equal(fresh.commit().field('count').error?.code, 'required')
```

`edit` には検査済みのレコードを渡します。TypeScript は開始時にも `Model.output` で検査し、保存した値に既定値付きのキーがなければエラーにします。新規の `create` は必須欄の入力値を用意して始めます。空文字列のような未完成の値を渡せます。`set`、`touch`、`commit`、`reset` などの操作は次の状態を返すので、返り値を画面の状態に反映します。

| 知りたいこと | 読むもの |
| --- | --- |
| 画面に出す値 | `draft` または `field('count').value` |
| その場でエラーを表示する | `issues` または `field('count').issues`。配列の子や関連項目のエラーも含む |
| 操作後に初めて表示する | フォーカスを離れるときに `touch('count')` し、`field('count').error` を読む。確定失敗時は全項目が対象 |
| 戻せる入力があるか | `isDirty` は初期入力との違い。`0012` と `12` は違う |
| 意味のある変更は何か | `changedFields` は妥当な出力の差分。無効なら `undefined`、新規なら出力にあるキー |
| 送信してよい値か | `result` の `success` と `data`。ここでは確定しない |
| 最後に確定した値 | `saved`。新規は確定するまで `undefined` |
| 操作の結果 | `status` は `idle`、`editing`、`invalid`、`saved`。現在の妥当性は `isValid` |

`draft`、`saved`、`result.data`、`field(...).value` は通常のオブジェクト、配列、バイト列を含めて分離した値です。入れ子の更新は `editor.update(d => { d.rows[0].title = 'New' })` のような同期関数にまとめられます。単一欄の `set` では変更した値だけをコピーします。検証は状態ごとに初回の参照時に行います。大きな一覧で単一欄だけ検査するときは `TicketForm.fields.price.validate(raw)` を使えます。

## 外部への保存を待つ場合

```ts
const submitted = initial.set('price', '015')
const candidate = submitted.result
assert(candidate.success)
assert.equal(candidate.data.price, '15.00')

// 送信完了までに利用者が別の欄を変更
const current = submitted.set('count', '-')
const done = current.commit(submitted)
assert.equal(done.saved?.price, '15.00')
assert.equal(done.draft.price, '15.00')
assert.equal(done.draft.count, '-')
assert.equal(done.reset().draft.count, '12')

const error = TicketForm.fields.title.issue('app.taken', '同じ名前が使われています。')
const rejected = submitted.report([error], submitted)
assert.equal(rejected.field('title').error?.code, 'app.taken')
assert.equal(current.report([error], submitted), current)
assert.equal(current.reset().commit(submitted).status, 'idle')
```

`commit` は手元の基準値を更新します。通信や永続化はアプリ側で行います。送信前の状態を `submitted` として捕まえ、保存成功時に最新の状態へ `commit(submitted)`、失敗時に `report(issues, submitted)` を適用します。送信後も入力が一致する欄だけが確定した表記に変わります。古い入力に対するエラーは表示せず、外部エラーは次の編集で消えます。`reset` や別の確定が済んだ後に届いた応答は無視します。

同時に複数の保存を走らせる場合の整合性、キャンセル後のサーバー状態、サーバーが値を変更する処理はアプリ側の責務です。同じ基準値への書き込みは直列化してください。`changedFields` はそのまま送信できるパッチではありません。特に「キーなしへ戻す」操作は通常の部分更新の省略と異なります。[欠損と部分更新](types.md#欠損部分更新新旧の共存)を参照してください。

## 編集した値から部分更新を作る

```ts
import { diff, json } from '@mofustack/schema'

const Update = Ticket.pick('count', 'price', 'notes').partial()
const candidateEdit = changed.result
assert(changed.saved && candidateEdit.success)
const patch = diff(Update, changed.saved, candidateEdit.data)
assert.deepEqual(json(Update).encode(patch), { price: '13.00', notes: null })
assert.deepEqual(Update.applyTo(ticket, patch), candidateEdit.data)
```

`count` に入力した `0012` は元と同じ人数なので、更新対象には入りません。無効な入力では `result.success` が `false` になります。更新対象外のタイトル変更や、保存したキーを消す操作は `diff` が [項目ごとのエラー](types.md#編集したモデルから部分更新を作る)で知らせます。新規作成や丸ごと置き換える保存では `result.data` をそのまま使えます。

## どの欄を文字列で編集するか

`form(Ticket)` は直下の `integer`、`number`、64ビット整数、任意精度整数、`decimal`、`instant` のうち空欄を一意に読めるものを選択します。`form(Ticket, 'price')` のように指定すれば、`count` は数値のままステッパーに渡せます。通常のテキスト、日付、絵文字などの入力は元から文字列です。入れ子のモデルは各モデルで入力を定義できます。

| 選択した欄の宣言 | 空文字列 |
| --- | --- |
| 必須 | `required` |
| 省略可能 | 出力のキーを省く |
| 必須かつ nullable | `null` にする |
| 省略と null の両方、または既定値あり | 自動変換の対象外。元の入力型で `unset`、`set(..., null)`、値の指定を使い分ける |

数値への変換は [入力の文法](contract.md#入力途中の数値) に従います。自動的に trim や全角半角変換をしません。空文字列が正当なテキスト欄ではそのままの値です。

## Schema と Forms の境界

```ts
import { textInput } from '@mofustack/schema/input'

const Arguments = textInput(Ticket, 'count', 'price')
assert.deepEqual(Arguments.parse(input), ticket)
assert.equal(Ticket.fields.count.validate('12')[0]?.code, 'type.integer')
```

- Schema 本体はモデルと制約を持ちます。任意の `@mofustack/schema/input` は CLI 引数などに使える文字列との変換を持ちます。旧 `Ticket.form('count')` は廃止しました。
- Forms が入力欄を選び、編集の基準値、タッチ、変更、取り消し、確定、外部エラーを管理します。UI フレームワークはアプリ側で選べます。
- [モデルだけのファイル](../examples/workshop/mofu.schema.ts) と [Forms を使う入口](../examples/workshop/mofu.forms.ts) を分けると、モデルだけを使う環境に Forms を読み込まずに済みます。CLI には `schema: 'mofu.forms.ts'` を指定し、元のモデルも再エクスポートします。
- IR には `inputs` として入力の名前、対象モデル、文字列として受け取る欄を記録します。編集中の状態は保存しません。入力をエクスポートするとネイティブの下書き型も生成され、ライブラリの編集機能を使えます。

## ネイティブで使う

[4言語の画面・CLI 例](editors.md) で実際の編集を確認できます。Swift の編集状態は値型です。Compose は `TextFieldState` に選択範囲と変換中の入力を任せ、Kotlin の読み取り専用リストを外から変更せずに `copy` で更新します。Rust は編集前の値を所有し、下書きだけを書き換えます。

| 操作 | Swift | Kotlin | Rust |
| --- | --- | --- | --- |
| 既存のモデルを開く | `EventForm.edit(saved)` | `EventForm.edit(saved)` または `edit(saved, draft)` | `EventForm::edit(saved)` |
| 生の変更 | `editor.isDirty` | `editor.isDirty` | `editor.is_dirty()` |
| 意味が異なる欄 | `editor.changedFields` | `editor.changedFields` | `editor.changed_fields()?` |
| 確定 | `try editor.commit()` | `editor.commit().getOrThrow()` で新しい状態 | `editor.commit()?` |
| 取り消し | `editor.reset()` | `editor.reset()` で新しい状態 | `editor.reset()` |

ネイティブの `edit` には検査済みの値を渡します。新規作成では下書き型を直接組み立てて `validated` を呼べます。タッチや非同期エラー表示は各 UI が管理します。生成されたコードの実行に JavaScript、Forms パッケージ、JSON は不要です。
