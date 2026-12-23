# エラーとメッセージ

アプリの分岐にはコードとパスを使います。画面に表示するときに言語に応じた文を選びます。

## パスの読み方 [#structure]

```ts
import { array, formatIssue, integer, object } from '@mofustack/schema'

const List = object({ rows: array(object({ count: integer().positive() })) })
const [issue] = List.validate({ rows: [{ count: 0 }] })
if (issue) {
  console.log(issue.path) // ["rows", 0, "count"]
  console.log(issue.code) // integer.minimum
  console.log(formatIssue(issue, 'ja'))
}
```

空のパスは値全体を示します。文字列は項目名、数値は0始まりの配列の添字です。未知のキーは宣言済みの項目の後に報告されます。数値の制約値は `limit`、数値型の精度を超え得る制約値は `exactLimit` に十進文字列で入ります。列挙値やタグが不正なときは、使える値の一覧が `expected` に入ります。

## 表示言語を選ぶ [#translate]

同じエラーを複数の言語で表示できます。TypeScript では `formatIssue(issue, "ja")`、Swift では `issue.message(.ja)`、Kotlin では `issue.message(MofuLocale.JA)`、Rust では `issue.message(MofuLocale::Ja)` を使います。[独自の検査](/docs/validation#custom)には `app.*` コードを付けます。

## 組み込みコード [#codes]

次の文面は現在の Schema の辞書から生成しています。波括弧の部分には検証時の値が入ります。

{{error-catalog}}
