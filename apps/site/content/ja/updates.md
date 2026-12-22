# 部分更新

意味が変わった項目だけをパッチにし、保存済みの値に反映して検証します。

## 変更できる項目を決める [#derive]

```ts
import { object, text, time, diff, sameValue } from '@mofustack/schema'

export const Studio = object({
  id: text(),
  opens: time(),
  note: text().nullable().optional(),
})
export const Update = Studio.omit('id').partial()

const before = Studio.create({ id: 'a', opens: '09:00', note: 'West' })
const after = Studio.create({ ...before, opens: '09:00:00', note: null })
```

`partial` は直下の項目だけを省略可能にします。入れ子のオブジェクトを指定すると全体を置き換えます。キーの省略は現状維持、明示した `null` は nullable な項目のクリアです。空文字列は文字列のままです。

## 差分を作って反映する [#diff]

```ts
const patch = diff(Update, before, after)
console.log(patch) // { note: null }
const result = Update.applyTo(before, patch)
console.log(result.opens) // 09:00
console.log(sameValue(Studio, result, after)) // true
```

秒を追加しても開店時刻は変わりません。書き込むのはメモだけです。`applyTo` は変更しなかったフィールドとの比較も含めて、反映後のレコード全体を検証します。

## 表現できない変更を扱う [#errors]

`id` を変更すると `patch.excluded` になります。`after` から `note` のキーを消すと `patch.unset` になります。パッチでは省略が「変更しない」を意味するためです。クリアには `null` を使い、キーそのものを消す用途には削除操作を別に定義します。

編集結果からパッチを作る例は[フォームの状態](/docs/form-state)を参照してください。端末間の競合解決はスキーマの範囲外です。
