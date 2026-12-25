# MofuStack

[公式サイト](https://mofustack.dev/ja) · [English](https://mofustack.dev/) · [ドキュメント](https://mofustack.dev/ja/docs) · [Playground](https://mofustack.dev/ja/playground) · [サイトの開発と検証](apps/site/README.md)

Mofu Schema と Mofu Forms をブラウザーで試せます。パッケージは未公開です。Mofu ORM と Mofu Sync は構想段階です。

## Mofu Schema

[English quick start](docs/quickstart.md) · [共通型と精度](docs/types.md) · [文字列と絵文字](docs/text.md) · [Forms](docs/forms.md) · [検証仕様](docs/contract.md) · [設計](docs/design.md) · [計測](docs/measurements.md)

TypeScript でモデルを宣言すると、同じ制約を Web、Swift、Kotlin、Rust の入力欄や保存処理に使えます。TypeScript 単体なら生成や設定は不要です。コアの実行時依存はゼロです。

```ts
import { object, text, integer, type Infer } from '@mofustack/schema'

export const Profile = object({
  name: text().min(1).max(50),
  age: integer().min(0).max(150).optional(),
  bio: text().max(500).nullable(),
})

export type Profile = Infer<typeof Profile>
const ada = Profile.create({ name: 'Ada', bio: null })
```

`age` は省略可です。`bio` はキーが必須で `null` も受け取ります。`create` では IDE が残りの項目を補完し、キーの書き間違いは型検査で分かります。型の分からない入力には `parse` を使います。どちらも実行時に検証し、違反があれば例外を投げます。分岐には `safeParse`、違反の一覧には `validate` を使います。型検査では `strict` と `exactOptionalPropertyTypes` を有効にします。

## 精度を保って JSON にする

```ts
import { decimal, emoji, instant, json, uint64 } from '@mofustack/schema'

export const Booking = object({
  id: uint64(),
  icon: emoji(),
  quantity: integer().positive().default(1),
  price: decimal(10, 2).min('0'),
  createdAt: instant(),
})

const booking = Booking.create({
  id: 18446744073709551615n, icon: '👨‍👩‍👧‍👦', price: '12.5',
  createdAt: '2028-03-01T08:00:00.123456789+09:00',
})
const wire = json(Booking.output)
const restored = wire.parse(wire.stringify(booking))
if (restored.id !== booking.id) throw new Error('ID changed')
```

`id` は TypeScript では `bigint`、JSON では十進文字列です。`price` は `"12.50"`、`createdAt` は `"2028-02-29T23:00:00.123456789Z"` になります。`emoji()` は家族の絵文字を1個として受け入れ、`🐾🐾` を拒否します。`quantity` は作成時に `1` で補います。`json(Booking.output)` は[読み戻す際に数量が欠けていればエラーにします](docs/types.md#保存済みの値を復元する)。[型対応表と保証](docs/types.md) · [実行できる例](docs/values.md)

## 入力欄を追加する

```ts
import { form } from '@mofustack/forms'

export const ProfileForm = form(Profile)
const editing = ProfileForm.edit(ada).set('age', '-')
const [issue] = editing.field('age').issues
// issue.path は ['age']、issue.code は 'type.integer'

const next = editing.set('age', '0032').commit()
if (!next.saved) throw new Error('No saved profile')
const saved: Profile = next.saved
// saved.age は 32、next.draft.age は '32'
```

[Forms](docs/forms.md) は任意の追加パッケージです。`-` のような途中の入力を保持し、空の `age` は省略として扱います。`Profile.parse` の `age` は数値のままです。フォームの状態を別のライブラリで管理する場合は `ProfileForm.parse(draft)` だけでも使えます。

## 手元で動かす

未公開のソース版です。Node.js 24.12 以降と npm を用意し、プロジェクト直下で実行します。

```sh
npm ci
npm run demo            # 最小の Profile
npm run demo:receipt    # 正確な値、JSON、変更検知
npm run demo:reactions  # 絵文字1個、文字列の検証と変換
npm run demo:workshop   # 入力、保存、部分更新
npm run generate        # Profile、Workshop、Receipt の生成
npm run check           # 生成漏れ、差分、絵文字データ、ライブラリの版の検査
```

- [Profile](examples/profile/mofu.schema.ts) は最小の宣言と [Swift](examples/profile/native/main.swift)・[Kotlin](examples/profile/native/Main.kt)・[Rust](examples/profile/native/main.rs) の JSON 入出力例です。
- [Receipt](examples/receipt/mofu.schema.ts) は64ビット整数、任意精度整数、金額、ナノ秒、バイト列を扱います。[Swift](examples/receipt/native/main.swift)・[Kotlin](examples/receipt/native/Main.kt)・[Rust](examples/receipt/native/main.rs) で直接生成・編集できます。
- [Reactions](examples/reactions/mofu.schema.ts) は Unicode Emoji 18.0 の検証、ULID、ホスト名などの例です。`npm run demo:reactions:native -- '🐾🐾' '🇯🇵' '👍🏻'` を使うと、[同じ編集操作を4言語で比較](docs/text.md#同じ入力で4言語を試す)できます。
- [Workshop](examples/workshop/mofu.schema.ts) は講座、登壇者、会場を含みます。`codecs: false` で [Swift](examples/workshop/generated/Models.swift)・[Kotlin](examples/workshop/generated/Models.kt)・[Rust](examples/workshop/generated/models.rs) を生成しています。各画面の保存先はアプリのメモリ内です。

```sh
npm ci --prefix examples/workshop/web
npm run web
```

[![講座の編集フォームと入力内容のプレビュー](docs/images/web.png)](docs/editors.md)

[React・SwiftUI・Compose・Rust の操作例](docs/editors.md)で、定員を `201` にしたときのエラーと `0032` に修正したときの保存結果を試せます。

## 公式サイトを手元で動かす

ルートの `npm ci` に続いて実行します。サイトの依存関係は [apps/site](apps/site/README.md) に分離しています。

```sh
npm ci --prefix apps/site
npm run site        # 開発サーバー
npm run test:site   # 別途実行。静的生成、リンク・翻訳の整合性、コード例の検証
```

## 自分のアプリに組み込む

[空のプロジェクトから導入する手順](docs/quickstart.md#use-the-local-packages)で、ローカルの `.tgz` からオフラインでインストールできます。再インストール用にアーカイブを残してください。

| 使いたい機能 | 追加するもの |
| --- | --- |
| 宣言・検証・型推論・型変換 | `@mofustack/schema`。モデルは [Standard Schema v1](https://standardschema.dev/schema)、`json(Model)` は [Standard JSON Schema v1](https://standardschema.dev/json-schema) に対応 |
| 画面の編集状態 | `@mofustack/forms`。依存先は Schema だけ |
| ネイティブ型の生成・[IR v3](examples/receipt/generated/schema.ir.json)・[JSON Schema](examples/receipt/generated/Receipt.schema.json) | 開発用の `@mofustack/cli`。信頼できる宣言と設定を使います。[CLI の仕様](docs/contract.md#cli) |

```sh
npm exec --offline -- mofu init
npm exec --offline -- mofu generate
npm exec --offline -- mofu generate --check
```

生成ファイルに入るのは宣言したモデルだけです。`MofuIssue` や `email()` の検査のような共通部分は、[言語ごとに1つのライブラリ](native/README.md)にまとめています。生成に使った CLI と同じバージョンを、アプリに一度だけ追加します。

| 言語 | 追加するもの |
| --- | --- |
| Swift | このリポジトリのパッケージにある `MofuSchema` |
| Kotlin | `dev.mofustack:mofu-schema` |
| Rust | 生成フォルダのクレート。`mofu-schema` はそのクレートの依存に入っています |

[言語ごとの書き方](docs/quickstart.md#use-native-types-directly)も参照してください。

## 検証する

| コマンド | 確認すること |
| --- | --- |
| `npm test` | 型推論、IDE 補完、TanStack Form、編集状態、IR、CLI のローカル導入、再生成の決定性と生成漏れ |
| `npm run verify` | 上記と4言語のコンパイル・実行、共通の入力・値・エラー、直接編集と部分更新 |
| `npm run test:types` | TypeScript 5.9・6.0・7.1 の NodeNext と Bundler で型推論と意図したエラーを検査 |
| `npm run test:features` | 機能を絞った宣言の生成とコンパイル。JSON の有無と、予約語などの名前も確認 |
| `npm run verify:interop` | [独立した実験](experiments/interop/README.md)で SQLite と Protobuf を往復し、新旧2版の部分更新と未知項目の保持も検査。ORM・Sync の本体は含みません |
| `npm run test:web`、`npm run test:swiftui`、`npm run test:compose` | 入力、エラー、取り消し、保存。[実行環境の準備](docs/editors.md) |
| `npm run measure`、`npm run measure:native`、`npm run measure:features` | [型検査、ビルド、サイズ、実行時間](docs/measurements.md) |

`verify` には Swift 6、JDK、Gradle、Rust と Cargo が必要です。[検証環境と対象外の範囲](docs/contract.md#verification)

## ライセンス

[MIT](LICENSE) です。`mofu generate` と Playground が出力したコードは、MIT の著作権表示を付けずに自由な条件で利用、変更、配布できます。生成コードが使う[各言語のライブラリ](native/README.md)は MIT です。アプリに組み込んで配布するときは、ほかの MIT ライブラリと同じように著作権表示を残してください。

絵文字の照合表は [Unicode License v3](packages/schema/UNICODE-LICENSE.txt) のデータから作っています。表は `@mofustack/schema` と各言語のライブラリに入っています。
