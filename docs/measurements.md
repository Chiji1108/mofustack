# 計測と再現方法

[設計判断](design.md) · [TypeScript と各ライブラリ](../scripts/measure.mjs) · [ネイティブのビルド](../scripts/measure-native.mjs) · [計測用アプリ](../tests/bench) · [未使用時の検査](../scripts/measure-features.mjs)

```sh
npm ci
npm run measure          # Mofu Schema のみ
npm run measure:compare  # 比較用の依存を .build/comparison に取得
npm run measure:native   # Swift、Rust、Gradle と JDK が必要
npm run measure:features # 照合表の有無とコンパイル後のサイズ
```

以下は [検証環境](contract.md#verification) での1回の実行例です。時間は CPU、キャッシュ、同時に動くプロセスに左右されます。性能の保証値や CI の合否条件には使っていません。

## Profile の宣言と読み込みコスト

[同じ40件の JSON](../tests/vectors.json) で Profile の合否を比較しました。全ライブラリで未知キーを拒否し、`name` は1〜50、`age` は省略可能な0〜150の整数、`bio` はキー必須で null または500文字以内とします。`undefined` は JSON に存在しないので、別途 JavaScript の値として試しました。

| ライブラリと書き方 | 式の文字数 | 合否の差 | `age: undefined` | gzip 後のバイト数 | 型検査 ms |
| --- | ---: | ---: | --- | ---: | ---: |
| Mofu Schema | 109 | 0 | 拒否 | 6,838 | 37 |
| Zod 4.6.7 `optional` | 123 | 0 | 受理 | 93,014 | 47 |
| Zod 4.6.7 `exactOptional` | 128 | 0 | 拒否 | 93,017 | 47 |
| TypeBox 1.4.10 `Type.Optional` | 205 | 0 | 受理 | 38,718 | 169 |
| Valibot 1.6.0 `exactOptional` とコードポイント数 | 219 | 0 | 拒否 | 1,729 | 95 |
| ArkType 3.0.11 の文字列式 | 97 | 3 | 拒否 | 129,516 | 77 |
| ArkType 3.0.11 `narrow` とコードポイント数 | 174 | 0 | 拒否 | 129,532 | 77 |
| Effect 4.2.1 `Schema` とコードポイント数 | 247 | 0 | 拒否 | 28,704 | 66 |

- 文字数は import と型別名を除いた宣言式から空白を取り除いて数えます。TypeBox では `Value.Check`、それ以外では `~standard.validate` を呼びます。合否だけの比較で、エラーの形や順序までは揃えていません。
- ArkType の文字列式では絵文字50個、ZWJ を含む人型絵文字の列、補助平面の文字を含む500文字の3ケースで差がありました。スカラー数を明示した版も計測しています。
- gzip は esbuild 0.28.2、browser、ES2023、ESM、minify を指定し、宣言と検証関数を含む出力を gzip レベル9で圧縮した値です。ライブラリ全体や別の import 経路、利用アプリ全体のサイズを表すものではありません。今回の小さい例では Valibot が最小でした。
- TypeScript 7.1.2 の `--extendedDiagnostics` の `Check time` を5回測った中央値です。`strict`、`exactOptionalPropertyTypes`、NodeNext、ES2023 と DOM の型定義を使い、ライブラリ検査も含めました。各例の実際のコードは実行後に `.build/comparison/*.mts` で読めます。

別の検査では、一つずつ異なる ID 型とキーを持つ100モデルに対し、各モデルの数値入力フォーム、部分更新、型付きの保存関数を宣言しました。型検査は44 ms、型のインスタンス化は296,030回でした。Profile 単独では31,667回です。型定義の読み込みコストを含むため、モデル数に比例するとは限りません。

## 絵文字の受理範囲

同じ [emoji-test.txt](../tests/unicode/emoji-test.txt) の5,244行について、Node.js 26.15.1 で各 API が受理した件数です。後ろの3列は具体的な入力の合否です。`🐾🐾` は公式の単一列に追加した例です。各 API が想定する用途や参照する Unicode の版によって結果は異なります。

| 宣言 | fully-qualified | minimally-qualified | unqualified | component | `❤` | `🏻` | `🐾🐾` |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| Mofu `emoji()` | 3,963 | 0 | 0 | 0 | × | × | × |
| Mofu `emoji({ allowUnqualified: true })` | 3,963 | 1,029 | 243 | 0 | ○ | × | × |
| Zod 4.6.7 `z.emoji()` | 3,963 | 1,029 | 243 | 4 | ○ | × | ○ |
| Valibot 1.6.0 `v.pipe(v.string(), v.emoji())` | 3,944 | 0 | 17 | 9 | × | ○ | ○ |

`❤️` と `1️⃣` はいずれも受理しました。Mofu は1個のアバターやリアクションを想定し、複数列や単独部品をどちらのモードでも拒否します。[ルールとデータの作り方](text.md)に詳細があります。

## 機能を使わなかった場合のサイズ

`npm run measure:features` は同じブラウザー向けビルドで使用する宣言だけを変えます。全行で絵文字と Forms の名前付き import を書いています。値はバイト数です。照合表と Forms の列は esbuild の `bytesInOutput` です。ほかのモジュールで増えた処理や圧縮率の差は含みません。

| 宣言 | minify 後 | gzip 後 | 絵文字データモジュール | Forms モジュール |
| --- | ---: | ---: | ---: | ---: |
| `object({ icon: text() })` | 19,107 | 6,715 | 0 | 0 |
| `text` に空白、接頭辞、部分文字列を指定 | 19,155 | 6,732 | 0 | 0 |
| `object({ icon: emoji() })` | 26,791 | 10,635 | 8,500 | 0 |
| 厳格と緩和の2項目 | 26,820 | 10,648 | 8,500 | 0 |
| `form(object({ icon: text() }))` | 26,349 | 8,843 | 0 | 4,067 |
| 金額、uint64、instant、bytes | 23,147 | 8,167 | 0 | 0 |

`emoji()` の追加は単一の文字列欄に対して gzip 後で3,920バイトです。表は両モードで1個です。コアの JS から IR 読み取り用の `ir.js` だけを除いて単純に連結すると107,308バイト、gzip 後は30,129バイトでした。これには JSON Schema、追加の型、絵文字とライセンスも含みます。未使用コードを除去しない環境での参考値です。

ネイティブは `codecs: false` で1フィールドの Avatar と、引数を検証して結果を出すプログラムをそれぞれコンパイルしました。`🐾🐾` と `👨‍👩‍👧‍👦` を実際に渡して動作を確認し、生成ファイルに不要な表や編集状態がないことも検査します。

| 言語 | 生成ソース text → emoji | 実行ファイルまたは JAR | Mach-O の `__TEXT` 内セクション合計 | ビルド ms |
| --- | ---: | ---: | ---: | ---: |
| Swift | 12,257 → 26,379 | 101,000 → 118,744 | 28,915 → 39,442 | 653 → 759 |
| Rust | 13,420 → 42,533 | 360,048 → 360,048 | 277,442 → 285,571 | 136 → 152 |
| Kotlin/JVM | 11,304 → 24,798 | 39,558 → 45,934 | — | 728 → 642 |

Rust は配列リテラルを使うためソースの増加が大きくなります。Mach-O のファイル長にはページ境界の余白が含まれます。今回の Rust のファイル長は同じでも、`size -m` で見ると `__TEXT` 内の合計が8,129バイト増えています。実測結果は `.build/payloads/result.json` にも出ます。

## TypeScript の実行

同期処理を同じ値で10万回ずつ実行し、ウォームアップを1組除いた7組の中央値を1回あたりに換算しました。UI 更新、ネットワーク、絵文字表の初回展開は含みません。

| 操作 | ns/回 |
| --- | ---: |
| 正常な Profile、Standard Schema | 135 |
| Profile の違反3件、Standard Schema | 212 |
| 定員の1欄 `validate('12')` | 34 |
| 正常な `EventForm.validate` | 690 |
| 違反3件の `EventForm.validate` | 720 |
| `set('capacity', '0032')` と項目の違反取得 | 841 |
| 登壇者、セッション、会場を含む `Workshop.validate` | 3,420 |
| `emoji().validate` 相当、家族1個 / 足跡2個 | 101 / 66 |
| `Receipt.validate` | 985 |
| `json(Receipt)` の文書パース / 書き出し | 1,567 / 2,178 |

## Swift・Rust・Kotlin/JVM

[Workshop](../examples/workshop/mofu.config.ts) の `codecs: false` を使用しました。定員の文字列だけ、Event、EventForm の3種類でそれぞれ正常と異常を交互に2万回検証し、違反数が想定どおりであることも確認します。4組のウォームアップ後、7組の中央値を1回あたりに換算しました。

| 環境 | 生成ソース B | ビルド ms | 成果物 B | 定員 ns | Event ns | EventForm ns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Swift | 48,876 | 1,864 | 318,440 | 186 | 560 | 594 |
| Rust | 64,175 | 317 | 376,688 | 71 | 138 | 133 |
| Kotlin/JVM | 41,693 | 723 | 136,350 | 205 | 357 | 386 |

ビルドは計測アプリを含む1回の経過時間です。Swift は `-Osize -whole-module-optimization`、Rust は `opt-level=s` とシンボル除去、Kotlin は Gradle の `--rerun-tasks installDist` で、依存のキャッシュと既存デーモンを使える状態です。サイズは Swift の動的リンク実行ファイル、Rust の実行ファイル、Kotlin のアプリ JAR です。JVM や別 JAR の標準ライブラリは含まれず、実機のダウンロードサイズとして相互比較できません。

[Rust の直接検証テスト](../tests/direct/main.rs) は専用プロセスでアロケーターを数えます。構築済みの正常な Workshop の借用検証を1,000回繰り返した区間ではアロケーションは0回でした。違反の収集、文字列変換、デコード、モデルの構築は別の処理です。
