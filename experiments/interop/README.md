# SQLite と Protobuf を通る往復試験

[Mofu Schema](../../README.md) · [型対応表](../../docs/types.md) · [データセット](../../tests/values/journey.ts) · [実行順](run.mjs) · [照合](verify.ts)

目的は、アプリから戻った型付きの値と、その比較結果が同じかを実ドライバーで確かめることです。このディレクトリは npm ワークスペース外の独立した試験です。Schema、Forms、CLI に SQLite と Protobuf の依存はありません。別端末を表す2つの DB ファイルと、移行試験用のコピーを同じ Mac 上で扱います。実機間の転送、永続化 API、一般用のマイグレーション機能、競合解決は含みません。

## 再現方法

リポジトリのルートで実行します。Swift 6 と SQLite3 モジュール、Node.js 24.12 以降、JDK、Gradle、Rust 2024 と Cargo、C コンパイラーが必要です。初回は依存の取得が必要です。

```sh
npm ci
npm run verify:interop
```

ルートの `check` で生成漏れを検出し、この実験専用の `npm ci` を実行します。[Rust のビルド](rust/build.rs) が同じ同梱版 protoc から Rust、Java、JavaScript と型定義を生成します。Swift、Kotlin/JVM、Rust、TypeScript をコンパイルし、各プロセスのファイルを次のプロセスが読みます。成功時は一時データを消し、失敗時には再調査用の `build/trip-…` を残します。

## 実行経路

| 段階 | 読むもの | 書くもの・照合するもの |
| --- | --- | --- |
| [TypeScript](seed.ts) | [Receipt](../../examples/receipt/mofu.schema.ts) と共通入力 | `json(Receipt)` で48件の JSON、更新9件、各適用後の期待値 |
| [Swift](swift/main.swift) | `MofuJSON.restore` で生成型へ復元 | SQLite A へ書き込み、閉じて再度開き、Swift の値と比較。JSON と各フィールドでの整列結果 |
| [Kotlin/JVM](kotlin/src/main/kotlin/Main.kt) | JDBC で A を読み、生成型を検査。更新 JSON を検査 | Protobuf バイナリ、異常データ、将来版のメッセージ、整列結果 |
| [Rust](rust/src/main.rs) | prost で Kotlin のバイナリを読む | 生成型へ変換、9回連続で更新し各結果を照合。異常値15件を拒否。SQLite B を書き直し、読んだ値から Protobuf を再生成 |
| Swift | B を別プロセスで再度開く | JSON と整列結果を出力 |
| [TypeScript](verify.ts) | Kotlin と Rust のバイナリ、Swift の JSON、A と B の DB | ProtoJSON 往復、行の値、変更キー、項目ごとの並び順、SQL の絞り込み、異常値のパスとコード、`PRAGMA integrity_check` を照合 |
| [新旧の共存試験](upgrade.ts) | v1 と v2 の Protobuf、B のコピー | v2 への移行、未知項目の保持と消失、旧版の部分更新、再度開いた DB の値と順序 |

同じ項目の復元を `sameValue` と厳密な値比較の両方で確認します。`-0` は最初の検証時に `0` に統一しています。共通入力には符号付き・符号なし64ビットの端、最大501桁の整数、24桁の金額、最小非ゼロと最大の binary64、Unix エポックの1ナノ秒前と1ナノ秒後、年の両端、空と4,096バイトの BLOB、NUL、BMP 外の文字、結合文字、省略・null・空文字列を含めています。

## 実測した挙動

macOS arm64 で SQLite は Swift 3.54.0、[JDBC](https://github.com/xerial/sqlite-jdbc) 3.55.0、[rusqlite](https://docs.rs/rusqlite/latest/rusqlite/types/index.html) と Node.js 26.15.1 では3.54.1でした。Protobuf は [Java 4.36.2](kotlin/build.gradle.kts)、[prost 0.14.6](rust/Cargo.toml)、[Protobuf-ES 2.17.0](package-lock.json) です。全48件と9更新が往復しました。15項目のソート後の ID 列が4言語と両 DB で一致しました。同値の行には挿入順を使います。

| 試したこと | 観測 | 採用した処理 |
| --- | --- | --- |
| SQLite の `DECIMAL(20,2)` 列へ `'999999999999999999.99'` を挿入 | `1000000000000000000` になった | 金額を正規化した TEXT で保持。任意精度整数も TEXT。双方の整列は符号、桁数、同桁の文字列順を組み合わせ、負数では向きを反転 |
| SQL の `INTEGER` 最大値を Node で読む | 既定の読み方は範囲エラー | [`setReadBigInts(true)`](https://nodejs.org/api/sqlite.html) を指定。通常の整数に戻す場合だけ `toSafeNumber` |
| 符号なし64ビットが signed の上限を超える | INTEGER の全域に収まらない | 順序も保存する8バイトのビッグエンディアン BLOB。Protobuf は uint64 |
| NaN を SQLite に渡す | NULL になった | `number` は保存前に有限性を検査。REAL の上限と NOT NULL も確認 |
| `A\0B` と長さ0のバイト列 | TEXT の16進値は `410042`、空の BLOB を NULL と区別できた | [明示したバイト数で bind](https://www.sqlite.org/c3ref/bind_blob.html) し、空の BLOB は Swift で zeroblob を使用。NUL を含む文字列の長さ検査はアプリ側 |
| `09:00` と `09:00:00` | 単なる文字列比較では異なる | 比較用の SQL 式で秒を補い、元の表記は保持。時点は UTC で9桁の TEXT |
| Protobuf の未知タグ120を将来版から prost で復元し再度出力 | 未知タグが消えた | 版が読めない場合は更新を拒否し、転送するなら元のバイト列をそのまま運ぶ |
| JSON 数値 `9007199254740993` と `1.0000000000000000001` を Node でパース | それぞれ `9007199254740992` と `1` になった | 完全な64ビットと任意精度の数は最初の JSON から文字列 |

SQLite の [型アフィニティー](https://www.sqlite.org/datatype3.html) と [STRICT](https://www.sqlite.org/stricttables.html) は役割が違います。STRICT でも不正な日付や `price = '1'` という非標準表記は TEXT として保存できます。8件の異常書き込みを DB が拒否し、5件の破損行を読み取り検査が検出することを試しています。通常の文字列順が数値順に一致しないことも確認します。

## 浮動小数点の読取精度

[共通の生成器](../../tests/values/binary64.ts) で有限な binary64 の2,047種類の指数部に、2つの符号、4つの仮数部を組み合わせます。ゼロの符号をそろえた後、入力のビットパターンを基準にします。全数検査ではありません。各値を `ReceiptPatch` の `ratio` に1つだけ指定します。

1. TypeScript で出力した16,376件を Swift が JSON から復元し、[SQLite の REAL 列](ratios.sql)へ保存します。
2. Kotlin が JDBC で読み、`optional double` を使って Rust に転送します。
3. Rust が受け取ったビット列を JSON を直接読んだ結果と比較し、SQLite B に書き込みます。再読して Protobuf を作ります。
4. [TypeScript の検査](ratios.ts) は両 DB の値と整列順、Swift が両 DB から書き出した JSON、Kotlin と Rust の Protobuf と各 ProtoJSON を照合します。

[serde_json 1.0.157](rust/Cargo.lock) の [既定設定だけで読む対照実験](rust/src/precision.rs) では4,502件で値が変わりました。例として `4.4501477170144023e-308` はビット列 `001fffffffffffff` から `0020000000000000` に変わりました。入力された有限の binary64 を JSON で往復させるには [float_roundtrip](https://github.com/serde-rs/json/blob/master/Cargo.toml) を使います。

[生成した crate](../../examples/receipt/generated/Cargo.toml) を [Rust の試験アプリ](rust/Cargo.toml) から参照した場合は差が0件でした。試験アプリは `serde_json = "1"` とだけ指定し、[Cargo の機能の統合](https://doc.rust-lang.org/cargo/reference/features.html#feature-unification)により、同じ依存に対して生成した crate が要求した設定が有効になります。両経路とも `npm run verify:interop` で実行します。通常の経路には一致を要求し、対照実験は将来の依存の変更に備えて差の件数を報告します。

## 存在と版を保持する

- 保存済みの行は完全な出力です。既定通貨を含め、必須列や既定値を含むべきフィールドの欠落を異常として扱います。初回入力に使う既定値を復元時に適用すると破損を隠します。2件目の通貨を抜いた `incomplete.json` に対して、[4言語の復元処理](../../docs/types.md#保存済みの値を復元する) が該当の項目を `required` と報告することも確かめます。
- [schema.sql](generated/schema.sql) の `memo_present = 0` と NULL は欠落、1 と NULL は明示 null、1 と TEXT は値です。[receipt.proto](generated/receipt.proto) では `oneof` の未選択、`google.protobuf.NullValue`、文字列を対応させます。`optional` や message の [明示的な存在](https://protobuf.dev/programming-guides/field_presence/) で0、false、空も送れます。
- `ReceiptChange` は ID の更新を禁止し、更新しない項目を欠落させます。欠落 → 維持、明示 null → クリア、指定値 → 置換です。`ReceiptPatch.applyTo` に相当する各言語の操作で、更新後も完全な制約を確認します。
- 9回の編集は4言語で `diff` にも渡します。[期待するキーの一覧](../../tests/values/journey.ts) と比較し、Swift の JSON、Kotlin と Rust の Protobuf、TypeScript の差分が一致することを検査します。最初の値から差分だけを順番に適用し、毎回の `sameValue` と、時刻の等価な表記を上書きしないことも照合します。
- [ProtoJSON](https://protobuf.dev/programming-guides/json/) は `json(Receipt)` とは独立した変換です。`int64` の人数も文字列になり、Timestamp の小数秒の桁数や null の表現も異なります。復元した型を介して比較します。
- [wire-failures.json](wire-failures.json) は必須キーの欠落、整数範囲、非有限数、小数桁、無効な秒・ナノ秒、未知 enum、バイト数超過などの期待値です。Rust と TypeScript で同じ失敗位置と理由を確認します。

## 新旧の読み手で同じメッセージを扱う

[新版の宣言](v2.ts) は既存の Receipt に `reaction: emoji().nullable().optional()` と `points: uint64().optional()` を追加します。廃止済みの17番を予約したまま、[v2 の Protobuf](generated/receipt_v2.proto) で18番に絵文字、19番に明示 null、20番にポイントを割り当てます。従来の48件は両項目とも欠落したまま読めます。新しい項目の値には家族の絵文字や国旗、明示 null、省略、0、2⁵³+1、2⁶⁴−1を含みます。

Kotlin が v2 のバインディングで書き出したメッセージに未知のタグ120も加え、旧版の経路を通した後に TypeScript の v2 で読み直しました。

| v1 の経路 | v2 の2項目と未知タグ120 |
| --- | --- |
| Java のメッセージをバイナリへ再出力 | すべて保持 |
| Protobuf-ES のメッセージをバイナリへ再出力 | すべて保持 |
| Protobuf-ES のメッセージを v1 の ProtoJSON にしてから再出力 | すべて消失 |
| Rust の prost でデコードして再出力 | すべて消失 |
| 版が未対応なら適用を拒否し、受け取ったバイナリをそのまま中継 | 元のバイト列と一致 |

各ライブラリの上記バージョンと試験経路での観測です。再シリアライズした結果の一致を中継の前提にできません。[Protobuf の未知フィールドの扱い](https://protobuf.dev/programming-guides/proto3/#unknowns)も参照してください。

[移行試験](upgrade.ts) ではトランザクション内で B のコピーに [v2 の表](generated/schema_v2.sql) を作成し、旧版の行をすべて引き継ぎました。新版の値を保存し、v1 のメモをクリアする更新だけを受け取って `UpdateV2.applyTo` で再検査すると、変更キーは `memo` のみです。2項目の整列順を照合し、`🐾🐾` を直接書き込んだ場合も再検査が `reaction` の `format.emoji` で検出しました。異常な書き込みを取り消し、DB を開き直して全48件と整合性を照合します。

## 宣言を変えたら

`npm run generate` でモデルを更新します。この実験は [IR](../../examples/receipt/generated/schema.ir.json) と [永続タグ](tags.json) を [plan.ts](plan.ts) で照合して SQL と .proto を組み立てます。モデルの宣言順を変えても番号と SQL は変わりません。タグは初回に割り当て、[廃止した名前と番号は予約](https://protobuf.dev/programming-guides/proto3/#reserved) します。

保存・転送の意味が変わる場合は `tags.json` の版を上げて [以前の契約](generated/contract.json) と比較します。`npm run generate --prefix experiments/interop` で試験用ファイルを更新し、`npm run verify:interop` で再検証します。[テスト](plan.test.ts) は無断の番号変更・再利用、必須項目の無条件追加、比較規則や Unicode の版の変更などを検出します。既定値のある必須出力を追加する場合も過去の行をどう補うかを明示します。v1 と [v2 の契約](generated/contract_v2.json) をそれぞれ固定しているため、次の版を試す際は新たな履歴を加えます。

この試験の変換コードは Receipt に限定して手書きしています。生成するのは SQL、Protobuf 定義、契約の記録と各言語のモデル・バインディングです。平坦なモデル以外や未実装の型は `Receipt.child has no lossless scalar adapter …` のように診断します。共通のデータと期待値は [tests/values](../../tests/values) から再利用できます。
