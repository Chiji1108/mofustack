# MofuStack 公式サイト

[English](https://mofustack.dev/) · [日本語](https://mofustack.dev/ja) · [ガイド](https://mofustack.dev/ja/docs/start) · [Playground](https://mofustack.dev/ja/playground) · [デザインと設計判断](DESIGN.md) · [初回の公開検証](VERIFICATION.md)

サイトだけで検証からネイティブコード生成まで試せます。パッケージは未公開です。ソース版をアプリに組み込む手順は[英語](content/en/start.md)と[日本語](content/ja/start.md)にあります。ORM と Sync のページは構想と実証実験を扱います。

## ローカルで起動する

Node.js 24.12 以降と npm を使用します。最初の3行はリポジトリ直下で実行します。

```sh
npm ci
npm ci --prefix apps/site
npm run site
```

Vite が表示するローカル URL を開きます。Cloudflare の認証情報、データベース、環境変数は不要です。サイトは独立した非公開の npm プロジェクトで、`packages/*` の3パッケージをローカル参照します。サイトの依存関係はライブラリ側に入りません。

## ビルドと動作確認

以降は `apps/site` で実行します。開発サーバーを止めてから、本番と同じファイルを使って検証できます。

```sh
cd apps/site
npm test
npm run dry-run
npm run preview
```

[ローカルのトップ](http://127.0.0.1:8787/) と [日本語の Playground](http://127.0.0.1:8787/ja/playground) を開きます。別の端末で同じディレクトリに移り、以下を実行します。

```sh
npm run test:assets
npm run test:browser
npm run test:native
npm run format:check
```

| コマンド | 検査内容 |
| --- | --- |
| `npm test` | ライブラリとサイトのビルド、型検査、翻訳の見出し・コードの一致、HTML、リンク先とフラグメント、検索データ、Markdown、サイトマップ、宣言の制限、型推論、コード例 |
| `npm run test:examples` | 準備済みの例をコンパイルして実行し、出力をコメントの期待値と照合。Playground と CLI が生成する Swift、Kotlin、Rust、Cargo.toml、JSON Schema、IR もバイト単位で比較 |
| `npm run test:native` | 上記に加え、Swift、Kotlin、Rust でガイドの編集例と通貨コード・64bit 整数・金額・ナノ秒の JSON 往復を実行 |
| `npm run test:assets` | 配信先と `dist/client` の本文を全件比較。404、HTML の変更防止、キャッシュと CSP のヘッダーも確認 |
| `npm run test:exports` | `test:examples` の結果と、実際にブラウザーから保存した8ファイルをバイト単位で照合。JavaScript を無効にしても英日それぞれのトップとガイドを読めることも確認 |
| `npm run test:browser` | Chrome で `test:e2e` → `test:layout` → `test:a11y` → `test:delivery` → `test:exports` の順に実行 |
| `npm run test:rollout` | `HTML_DIST` の HTML と CSP から、`BASE` 上の別の版の JS や CSS を読む。トップのフォーム、Playground の型推論とコード生成を確認 |
| `npm run dry-run` | Wrangler が読むファイルと設定を検査。アップロードは発生しない |

ブラウザーテストはインストール済みの Google Chrome を使います。モバイルはタッチ対応の狭いビューポートでの試験です。追加で WebKit と Firefox の実行ファイルを用意する場合は次の手順を使えます。

```sh
./node_modules/.bin/playwright-core install webkit firefox
BROWSER=webkit npm run test:e2e
BROWSER=firefox npm run test:e2e
```

ネイティブの実行環境は[本体の検証環境](../../docs/contract.md#verification)に合わせています。Swift 6、JDK、Gradle、Rust と Cargo が必要です。テストは Cargo をオフラインで起動します。空の環境では先にリポジトリ直下で `npm run verify` を実行して依存パッケージを準備します。

## ページを編集する

- トップと製品ページは [src/pages](src/pages) にあります。共通ナビゲーションと検索は [src/ui](src/ui)、ページ名と概要は [src/pages.ts](src/pages.ts)、URL とメタデータは [src/meta.ts](src/meta.ts) にあります。
- ガイドを追加するときは [content/en](content/en) と [content/ja](content/ja) に同名の Markdown ファイルを作り、[src/guide.ts](src/guide.ts) の順序に追加します。1行の見出し、空行、1行の概要、空行の順で始めます。節には `## Section [#stable-id]` のように、翻訳後も変わらない ID を指定します。
- 本文中の内部リンクは `/docs/start#try` のように英語側のパスで書きます。ビルド時に言語ごとのパスへ変換します。型名にはコードスパンを使い、HTML は書きません。連続する別言語のコードブロックはタブになります。英日で同じ例を使用します。
- ページの追加や Markdown、Schema、Forms、CLI の変更後は `npm run prepareSite` で生成データを更新するか、`npm run dev` を起動し直します。通常の TSX と CSS の変更は Vite に反映されます。
- [src/play/catalog.ts](src/play/catalog.ts) は宣言と JSON の初期値、[src/recipes.ts](src/recipes.ts) は製品ページの実行例です。検証エラーの一覧は Schema のメッセージ、ベンチマークは[実測の表](../../docs/measurements.md)から作ります。計測条件を変えた場合は [scripts/measurements.mts](scripts/measurements.mts) と両言語の説明も点検します。
- `src/generated`、`src/routeTree.gen.ts`、`public/docs`、`public/ja`、検索インデックス、アイコン、サイトマップは生成物です。[Markdown 版](https://mofustack.dev/ja/docs/start.md)、[llms.txt](https://mofustack.dev/llms.txt)、[英語全文](https://mofustack.dev/llms-full.txt)、[日本語全文](https://mofustack.dev/ja/llms-full.txt)も同じ原稿から作ります。
- OGP は初回ビルド後に `npm run social` で英日のトップから生成し、`npm run build` で反映します。マスコットについては[制作手順](DESIGN.md)を参照してください。

## Cloudflare Workers

[wrangler.jsonc](wrangler.jsonc) は Worker `mofustack` に `dist/client` を配信する設定です。[TanStack Start のプリレンダリング](https://tanstack.com/start/latest/docs/framework/react/guide/static-prerendering)を使います。公開するのは静的ファイルのみです。[Cloudflare の静的サイトと 404](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/)に合わせ、存在しない URL には `404.html` と HTTP 404 を返します。`dist/server` は公開しません。

`mofustack.dev` はこの Worker の [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) として接続済みです。再デプロイのたびに DNS や他のホストを変更しないよう、`routes` は構成ファイルから外しています。通常の更新で Custom Domain の付け直しや DNS 操作は不要です。

### 更新の準備

公開前にアカウント、Worker 名、現在のバージョン、ドメインの割り当てを照合します。手元に残した前回の `dist/client` と本番が一致することも確かめます。再ビルドするとプリレンダリング時刻と CSP ハッシュが変わることがあります。前回の実物を使ってください。

[バージョンの食い違い](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)で、開いたままのタブや切り替え中のブラウザーが JavaScript を読めなくなる場合があります。[stage](scripts/rollout.mts) は新旧両方のハッシュ付きファイルとライセンスを含むディレクトリを2つ作ります。`prepare` は旧ページのまま新ファイルを追加します。`activate` はページを切り替えて直前のファイルも残します。2世代以上前のタブや、ハッシュの付かない API の互換性は保証しません。

以下は `apps/site` で実行します。`.build/releases/current` はローカルに保管した前回の Worker バージョン ID です。新しい環境では前回の配信に使ったビルドを取り寄せてください。`.build/releases` は Git 管理外です。

```sh
previous=".build/releases/$(cat .build/releases/current)"
live=https://mofustack.dev
SITE_DIST="$previous" BASE="$live" npm run test:assets
npm test
label=$(date -u +%Y%m%dT%H%M%SZ)
release=".build/rollouts/$label"
npm run stage -- "$previous" "$label"
npm run dry-run -- --assets "$release/prepare"
npm run dry-run -- --assets "$release/activate"
```

ここまではアップロードしません。配信候補のファイルと差分を確認し、ローカルで `npm run preview -- --assets "$release/activate"` を起動します。別の端末で同じ `release` を設定し、次を実行します。`prepare` を配信して `activate` の HTML を読む逆方向も試せます。複数の Wrangler を同時起動する場合は `--port`、`--inspector-port`、`--persist-to` を別々にします。

```sh
SITE_DIST="$release/activate" npm run test:assets
HTML_DIST="$release/prepare" npm run test:rollout
npm run test:browser
```

### 本番の切り替え

次の2つの手順で本番が変わります。公開の許可を受けたときだけ、上で設定した変数を使って手順ごとに実行します。最初の配信から新しいファイルの URL にアクセスできるため、新旧両方の公開内容を先に確認します。

```sh
./node_modules/.bin/wrangler deploy --config wrangler.jsonc --assets "$release/prepare"
SITE_DIST="$release/prepare" BASE="$live" npm run test:assets
HTML_DIST="$release/activate" BASE="$live" npm run test:rollout
```

切り替え前に前段のデプロイ完了と配信への反映を確認します。1か所の応答だけで世界中の反映完了は判断できません。エラーや想定外の更新があった場合はここで止めてください。

```sh
./node_modules/.bin/wrangler deploy --config wrangler.jsonc --assets "$release/activate"
dig +short mofustack.dev A
dig +short mofustack.dev AAAA
curl -fsSI "$live/"
SITE_DIST="$release/activate" BASE="$live" npm run test:assets
HTML_DIST="$release/prepare" BASE="$live" npm run test:rollout
BASE="$live" npm run test:browser
```

公開後に `dist/client` を `.build/releases/<activate の Worker バージョン ID>` にコピーし、`.build/releases/current` に ID を1行で保存します。次回 `stage` に渡すのはこのコピーです。問題が出た場合は `prepare` のバージョンに戻すと、新旧のファイルを残したまま前のページを配信できます。

### ヘッダー

[配信ヘッダー](https://developers.cloudflare.com/workers/static-assets/headers/)は [scripts/finalize.mts](scripts/finalize.mts) がページ単位で作ります。HTML では `no-transform` によって [Web Analytics の自動挿入](https://developers.cloudflare.com/web-analytics/get-started/)とメールアドレスの書き換えを防ぎ、スクリプトには CSP ハッシュを指定しています。HTML はこの設定で圧縮されずに届く場合があります。JS、CSS、フォント、検索用 JSON、Markdown には圧縮を許可し、ハッシュ付きファイルだけ長期キャッシュします。ヘッダーのルール数上限を超える前にビルドを失敗させます。
