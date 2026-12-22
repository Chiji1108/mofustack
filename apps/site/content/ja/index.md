# MofuStack とは

MofuStack は TypeScript でモデルを宣言し、同じ検証規則を TypeScript・Swift・Kotlin・Rust で使うための開発ツールです。

## 4言語で共有する宣言 [#model]

プロフィールには、空でない名前、絵文字1個、省略できる誕生日があります。Web と iOS の両方で、どの入力を絵文字1個と数えるかを揃えたいとします。

```ts
import { object, text, emoji, date, type Infer } from '@mofustack/schema'

export const Profile = object({
  name: text().nonempty(),
  avatar: emoji().default('🐾'),
  birthday: date().optional(),
})

export type Profile = Infer<typeof Profile>
```

[プロフィールを試す](/playground?example=profile&view=validate)で、`avatar` に `"🇯🇵"`、次に `"🐾🐾"` を入れます。国旗は通ります。肉球が2つあると `["avatar"]` に `format.emoji` が返ります。キーを消すと既定値が入ります。

## 必要な機能を選ぶ [#choice]

- [Mofu Schema](/schema) は型推論、検証、JSON 変換を担当します。実行時依存はゼロです。TypeScript だけのアプリならここまでで使えます。
- [Mofu Forms](/forms) は編集中の値と保存済みの値を分けます。依存先は Schema だけです。画面には好きな UI を使えます。
- [コード生成](/docs/generate) は各言語のモデルとフィールド検証器を作ります。JSON 対応も追加できます。生成したコードの実行に JavaScript エンジンは不要です。

## 共通の規則が役立つ場面 [#tradeoffs]

すでに TypeScript の検証ライブラリを使っている場合、同じ規則が必要な場所を考えてみてください。Mofu では端末間でエラーのパスとコードが揃います。入力欄の検証は JSON に変換する前から使えます。

生成できるのは言語間で共有できる規則です。独自の JavaScript 関数はアプリ内で使います。小さなモデルでの[サイズと挙動の比較](/benchmarks)も参考にしてください。

## 現在の提供状況 [#status]

Schema・Forms・CLI は開発中で、パッケージは未公開です。アカウントなしで[ブラウザーから始められます](/docs/start)。[Mofu ORM](/orm) と [Mofu Sync](/sync) は構想段階です。
