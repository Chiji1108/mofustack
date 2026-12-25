# ネイティブコードを生成する

イベントの定員を編集するモデルと下書きを生成し、3つの言語のアプリで使います。

## CLI を追加する [#cli]

生成ファイルは[プレイグラウンド](/playground?example=event&view=swift)でインストールせずに確認できます。ソースを持っている場合は[導入手順](/docs/start#local)で作ったアプリに [Forms](/docs/forms#add) を追加し、同じシェルで次を実行します。

```bash
npm pack --offline --silent "$root/packages/cli"
npm install -D --offline ./mofustack-cli-*.tgz
```

## mofu.schema.ts を作る [#model]

モデルとフォームは名前を付けてエクスポートします。CLI は宣言と設定を Node.js で読み込むので、信頼できるローカルファイルを使います。宣言を複数のファイルに分けた場合は、`./order` や `./order.js` と書いても `order.ts` を読み込みます。ブラウザーでは宣言に必要な構文だけを読み取り、任意の JavaScript は実行しません。

```ts
import { form } from '@mofustack/forms'
import { integer, object, text } from '@mofustack/schema'

export const Event = object({
  title: text().nonempty(),
  capacity: integer().min(1).max(200),
})
export const EventForm = form(Event)
```

## mofu.config.ts を作る [#config]

次の設定では、JSON の読み書きを省いたモデルと検証器を生成します。各言語のガイドもこの設定を使います。

```ts
import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
  codecs: false,
})
```

## ファイルを生成して確認する [#run]

```bash
npm exec --offline -- mofu generate
npm exec --offline -- mofu generate --check
```

`generated/` を開き、[Swift](/docs/swift)・[Kotlin](/docs/kotlin)・[Rust](/docs/rust) のガイドへ進みます。各言語のファイルに入るのは自分で宣言したモデルだけです。エラーの型や `email()` の検査のような共通部分は、言語ごとに1つの Mofu Schema ライブラリから読み込みます。ライブラリは生成に使った CLI と同じバージョンにします。必要な名前とバージョンは各ファイルの2行目に書かれています。

同じフォルダに `schema.ir.json`、`Event.schema.json`、マニフェストも入ります。マニフェストは生成物と一緒に保管してください。2つ目のコマンドは書き込まずに確認し、不足・差分・古い出力があれば失敗します。

## 入力途中の値を検証する [#try]

定員にマイナス記号だけを入れて、エラーを確認します。続いて `0032` と入力し、数値の `32` が保存できることを確認します。タブで各言語の実装を切り替えられます。

{{native-examples}}

## 生成オプション [#options]

| オプション | 既定 | 用途 |
| --- | --- | --- |
| `schema` | `mofu.schema.ts` | モジュールまたは検査済みの `.ir.json` |
| `outDir` | `generated` | 設定ファイルからの相対パス |
| `targets` | 4種類すべて | 言語と JSON Schema を選択。空配列なら IR のみ |
| `codecs` | `true` | ネイティブの JSON 処理を生成 |
| `ordering` | `false` | スカラー項目の並べ替えを追加 |
| `kotlinPackage` | `dev.mofustack.generated` | Kotlin パッケージ名 |
| `rustCrate` | `mofu-models` | `null` で Cargo.toml を省略 |

空のプロジェクトでは `mofu init` で Profile の宣言と設定を作れます。既存のファイルは上書きしません。
