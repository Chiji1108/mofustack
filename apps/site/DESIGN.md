# MofuStack のサイト設計

最初にプロフィールの宣言を見せます。絵文字を変えると成否が分かり、誕生日を必須にすると3言語の型が変わります。ブラウザーだけでここまで試せることを、未公開の段階での導入体験としました。

## 参考にしたサイト

2026年12月に公式ページの最初の画面、ナビゲーション、コード例を比較しました。各サイトで印象に残った点と、MofuStack での判断を記します。

| サイト | 観察した点 | MofuStack での判断 |
| --- | --- | --- |
| [Drizzle](https://orm.drizzle.team/) | 手描きのキャラクターと、対象ごとの入口が同じ画面にある | 1体のマスコットと4つの言語マークで対象を示す。最初にプラットフォームを選ばせず、同じ宣言で切り替える |
| [Prisma](https://www.prisma.io/) | 開発者の作業全体を見出しに置き、実物の UI が下に続く | 見出しは「ひとつの定義を、4つの言語で。」に絞り、次の画面には入出力の対を置く |
| [Astro](https://astro.build/) | 深い色の背景、短い見出し、次に進む操作がひとまとまりになっている | 紫の光はヒーロー付近で使う。ドキュメントのコード背景は均一に保つ |
| [Vite](https://vite.dev/) | ロゴの立体表現と開始コマンドが近く、ツールを思い出しやすい | 立体表現は事前にレンダリングする。パッケージ公開までは開始ボタンからブラウザーで動く例に進む |
| [TanStack](https://tanstack.com/) | 共通ナビゲーションから複数の製品を発見できる | 各製品の入口と説明を分離し、開発中の Schema・Forms と構想中の ORM・Sync を明示する |
| [Hono](https://hono.dev/) | 短いコードから利用時の構文を想像できる | 最初の例は3項目。生成物の冒頭でモデルの形を示し、コピー時にはコンパイルに必要なファイル全体を渡す |
| [Zod](https://zod.dev/) | 初めて読む人の導入とリファレンスの検索が同じ場所にある | ガイド、各製品、Playground から共通の検索を開く。エラーコードでも該当する節に移動できる |
| [Valibot](https://valibot.dev/) | 導入と Playground が並び、読み始めるか試すかを選べる | 両方を最初の画面に置く。Playground 側でサンプルと表示するファイルを URL で指定できる |
| [Effect](https://effect.website/) | 複数の概念をタブごとのコード例で説明している | 同じ入力の推論型、変換結果、ネイティブファイル、IR を切り替える。切り替えても入力を保持する |
| [Better Auth](https://www.better-auth.com/) | README やコードに近い面を製品紹介の中で読める | 製品ページに実行済みの例を載せ、詳細な手順はガイドにまとめる |
| [shadcn/ui](https://ui.shadcn.com/) | コンポーネントを組み合わせた実画面が用途を伝える | Forms では編集欄とその操作によって変わる差分を並べる。`0012` と `12` の違いを自分で確かめられる |
| [Linear](https://linear.app/) | 余白と文字の強弱で製品画面に視線を集めている | エディターではマスコットを省き、同じ高さのツールバーと細い境界線で宣言と生成物を仕切る |

## ブランドと読みやすさ

[マーク](public/brand/mark.svg)は丸みのある顔と、重なった板を1色で描きました。トップの立体版は顔と台座を中心に置き、言語マークを周囲に配置します。上の画像は装飾扱いで、言語名と操作は下の HTML から利用できます。動きを減らす設定ではアニメーションとトランジションを停止します。

英語の見出しに Plus Jakarta Sans、本文に Geist、コードに Geist Mono を使用します。ラテン文字のフォントを同一オリジンから配信し、日本語は端末のフォントを使います。[配色](src/style.css)はライト、ダークの両方で本文、補助テキスト、コード、成功・失敗を分けています。エラーの判別にはコードやメッセージも使います。

### マスコットを変更するとき

[Blender の生成スクリプト](brand/render.py)は、形、毛、照明、ポーズ、カメラをコードで定義します。普段のビルドには [WebP](public/brand) を使います。再制作するときだけ Python 3.11 と `bpy` が必要です。以下は `apps/site` での例です。

```sh
python3.11 -m venv .build/art
.build/art/bin/python -m pip install bpy==4.5.6 numpy==1.26.4
POSE=stack RES=1152 SAMPLES=64 OUT="$PWD/.build/mofu.png" .build/art/bin/python brand/render.py
POSE=schema RES=468 SAMPLES=25 OUT="$PWD/.build/lean.png" .build/art/bin/python brand/render.py
POSE=forms RES=468 SAMPLES=25 OUT="$PWD/.build/wink.png" .build/art/bin/python brand/render.py
```

主画像は透過を保ったまま幅 480 / 960 px の WebP に変換します。小さいポーズは 468 px のまま使います。端末ごとの選択は [Mascot](src/ui/mascot.tsx) の `srcSet` と `sizes` で制御します。OGP の更新は [README](README.md) を参照してください。

## サイトとコード生成器の境界

1. [準備処理](scripts/prepare.mts)がドキュメント、ネイティブ用テンプレート、型宣言、検索用データを作ります。[Fumadocs](https://www.fumadocs.dev/docs/tanstack-start) の見出し、GFM、文書構造プラグインを使い、目次の追従には Fumadocs UI と Core を使います。検索は言語ごとの静的 JSON を開いたときだけ取得し、端末内で照合します。
2. [TanStack Start](https://tanstack.com/start/latest/docs/framework/react/guide/static-prerendering) が全 URL をビルド時にレンダリングします。トップやガイドは本文を含む HTML を返し、テーマ、コピー、フォーム、検索、エディターには React を使います。Web フォント、検索、コード生成に外部サービスは不要です。
3. Playground は [CodeMirror](src/play/editor.tsx) を遅延読み込みします。[Babel の構文解析器](https://babeljs.io/docs/babel-parser)でテキストを構文木にし、[許可した宣言](src/play/declarations.ts)だけから実際の Mofu Schema と Mofu Forms のオブジェクトを作ります。名前付きインポートは固定の対応表で照合します。`type X = Infer<typeof Model>` と `Input` を許可します。利用者の関数の実行、ネットワークからのモジュール読み込み、`eval` はありません。
4. [生成処理](src/play/engine.ts)は `toIR` と [CLI の共通 emitter](../../packages/cli/src/emit/portable.ts) を使います。CLI はディスク、ブラウザーはビルド済みの静的データからテンプレートを取得します。生成ファイルを CLI とバイト単位で比較します。単独のスカラー型は検証、型、JSON Schema で試せます。ネイティブのファイルを生成するにはオブジェクトなどの名前付き宣言を使います。
5. 「型」を開いたときにだけ [TypeScript の Worker](src/play/inference.ts) を起動します。ブラウザーの推論は TypeScript 6.0.3 の JavaScript API と、同梱した標準ライブラリ・Schema・Forms の型定義を使います。プロジェクトの型検査は TypeScript 7.1.2 です。サンプルとダウンロード可能な推論結果の両方をコンパイルします。

### 保護範囲とコスト

[Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) は UI から重い処理を分離します。入力の制限は構文木の検査と [上限値](src/play/syntax.ts) で実施します。宣言長、JSON 長、入れ子の深さ、参照展開量などを制限し、処理時間を超えた Worker は停止します。配信時の [CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) でも Worker の接続先を制限します。ローカル CLI は Node.js でファイルを読み込むため、信頼できるファイルにだけ使用してください。

利用者の入力は React と Worker のメモリに置きます。言語やタブを切り替えても Playground 内では保持します。再読み込みで消えます。URL に残すのはサンプル、選択中の機能、表示形式です。端末に保存する設定はテーマのみです。

[配信テスト](tests/delivery.mts) は Chrome の新規コンテキストで初回表示を観察し、通常ページでエディターやコンパイラーが読み込まれた場合に失敗します。gzip サイズはローカルのファイルから算出します。LCP とレイアウトシフトは開発用の計測で、[Core Web Vitals](https://web.dev/articles/vitals) の実利用者の分布や INP の代用にはできません。
