# 最初のモデルを作る

ブラウザーで小さなプロフィールを作り、存在しない誕生日を検出して、生成された Swift のモデルを確認します。

## エディターを開く [#try]

[プレイグラウンド](/playground?example=profile&view=validate)を開きます。宣言と入力はブラウザー内で処理します。Mofu の関数は読み込み済みです。宣言を次の内容に置き換えます。

```ts
const Profile = object({
  name: text().min(1).max(50),
  birthday: date().optional(),
})
```

## 入力を確かめる [#check]

**検証**を選び、入力欄に次の JSON を貼り付けます。

```json
{
  "name": "Ada",
  "birthday": "2027-02-29"
}
```

`["birthday"]` に `format.date` が表示されます。年を `2028` に直すと検証に通ります。キーごと消すと結果には名前だけが残ります。`null` を指定すると `not_nullable` が返ります。

## 生成したモデルを見る [#generate]

**Swift** を選び、`public var birthday: String?` を探します。宣言から `.optional()` を消すと疑問符が消えます。**Kotlin**・**Rust**・**型** に切り替えて同じ変更を確認できます。

宣言の右上のダウンロードボタンで `mofu.schema.ts` を保存できます。インポートと名前付きエクスポートが補われるため、[CLI](/docs/generate) 用の宣言として使えます。コピーするとエディターの内容をそのまま取得できます。

## ソースが手元にある場合 [#local]

パッケージは未公開です。ソースが手元にある場合は Node.js 24.12 以降と npm を用意し、プロジェクトのルートで実行します。

```bash
npm ci
npm run demo
npm run demo:receipt
npm run demo:workshop
```

最初のデモはプロフィールを検証します。続く2つで精度を保つ変換とフォーム編集を試せます。別のアプリで使う場合は、同じシェルで次を実行します。作成したアーカイブは再インストール用に残してください。

```bash
npm run build
root="$PWD"
mkdir my-app && cd my-app
npm init -y
npm pkg set type=module
npm pack --offline --silent "$root/packages/schema"
npm install --offline ./mofustack-schema-*.tgz
```

TypeScript で `strict` と `exactOptionalPropertyTypes` を有効にします。[Schema の使い方](/docs/schema)ではこのローカルパッケージを使います。必要に応じて [Forms](/docs/forms) や [CLI](/docs/generate) を追加してください。
