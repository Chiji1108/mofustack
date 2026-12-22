# スキーマを定義する

ひとつの宣言から、エディターの補完、入力型、実行時の検証を得られます。

## フィールドを宣言する [#declare]

```ts
import { integer, object, text, type Infer, type Input } from '@mofustack/schema'

const Profile = object({
  name: text().trimmed().nonempty(),
  age: integer().min(0).max(150).optional(),
  bio: text().max(500).nullable(),
  visits: integer().nonnegative().default(0),
})

type NewProfile = Input<typeof Profile>
type Profile = Infer<typeof Profile>
```

`Input` は渡せる値の型、`Infer` は結果の型です。`NewProfile` の `visits` は省略できます。`Profile` の `visits` は必ず数値です。型と値には同じ名前を付けられます。

## 省略と null を区別する [#presence]

| 宣言 | キーがない場合 | 値が `null` の場合 |
| --- | --- | --- |
| `text()` | エラー | エラー |
| `text().optional()` | 省略 | エラー |
| `text().nullable()` | エラー | null を保持 |
| `text().nullable().optional()` | 省略 | null を保持 |
| `text().default("Ada")` | `"Ada"` を補う | エラー |

明示した `undefined` は検証に失敗します。空文字列、`0`、`false` は値として扱います。未知のキーは `unknown_key` になります。

## 作成と復元を使い分ける [#create]

```ts
const input: NewProfile = { name: 'Ada', bio: null }
const saved: Profile = Profile.create(input)
console.log(saved.visits) // 0
console.log(Profile.output.safeParse(input).success) // false
```

入力の型が分かる場合は `create`、外部データには `parse` や `safeParse` を使います。保存済みのモデルには既定値も入っているはずです。`Profile.output` は、新しい既定値で値が変わる前に欠落を検出します。

[検証](/docs/validation)では項目単位のチェックを、[JSON 変換](/docs/json)では通信時の表現を扱います。
