# 各言語のライブラリ

`mofu generate` の出力が使う共通部分です。エラー、検査、メッセージ、正確な値の型、JSON の読み書き、下書きの編集を持ちます。3つとも未公開です。[追加の手順](../docs/quickstart.md#use-native-types-directly)

| 言語 | 名前 | 必要なコンパイラー | 動く環境 | 依存 |
| --- | --- | --- | --- | --- |
| [Swift](swift/Sources/MofuSchema) | `MofuSchema`。[Package.swift](../Package.swift) はリポジトリの直下 | Swift 6.1 | iOS 13、macOS 10.15、tvOS 13、watchOS 6、visionOS 1 | Foundation |
| [Kotlin](kotlin) | `dev.mofustack:mofu-schema` | Kotlin 2.3 | JVM 11、Android 8.0(API 26) | kotlinx-serialization-json |
| [Rust](rust) | `mofu-schema` | Rust 1.88 | std が使える環境 | `serde_core` と `serde_json`。`default-features = false` ならなし |

## 公開 API と生成コード用の API

アプリから使うのは `MofuIssue`、`MofuInstant`、`MofuEditor` のような `Mofu` で始まる型です。生成コードだけが使う部分は別の入口に分けてあり、版によって変わります。

| 言語 | 生成コード用の入口 |
| --- | --- |
| Swift | `@_spi(Codegen) import MofuSchema` |
| Kotlin | `dev.mofustack.schema.codegen` と `@MofuCodegenApi` |
| Rust | `mofu_schema::codegen` |

## 版と写しを揃える

CLI、npm パッケージ、3つのライブラリは同じ版にします。表示文、絵文字の照合表、ライセンスは TypeScript 側が原本です。次のコマンドで写し、`npm run check` で差と版の違いを検出します。

```sh
npm run generate:native
```

テストは [生成したコードと一緒に](../docs/contract.md#verification) 実行します。4言語で同じ入力を読み、値とエラーを照合します。

## ライセンス

[MIT](../LICENSE) と、絵文字の照合表の [Unicode License v3](../packages/schema/UNICODE-LICENSE.txt) です。生成されたファイル自体に MIT の表示は不要です。
