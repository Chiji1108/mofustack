# 型対応表

アプリで操作する型と JSON 表現の対応です。往復時の保証は、型の検証に通った値に対して適用されます。

## スカラー値 [#scalar]

| Mofu | TypeScript | Swift | Kotlin | Rust | JSON |
| --- | --- | --- | --- | --- | --- |
| `text` | string | String | String | String | string |
| `boolean` | boolean | Bool | Boolean | bool | boolean |
| `integer` | number | Int64 | Long | i64 | number |
| `int32`, `uint32` | number | Int64 | Long | i64 | number |
| `int64` | bigint | Int64 | Long | i64 | string |
| `uint64` | bigint | UInt64 | ULong | u64 | string |
| `bigInteger` | bigint | MofuBigInteger | BigInteger | MofuBigInteger | string |
| `number` | number | Double | Double | f64 | number |
| `decimal(10, 2)` | `Decimal<10, 2>` | `MofuDecimal<_10, _2>` | MofuDecimal10x2 | `MofuDecimal<10, 2>` | string |
| `date`, `time`, `dateTime` | string | String | String | String | string |
| `instant` | Instant | MofuInstant | MofuInstant | MofuInstant | string |
| `bytes` | Uint8Array | Data | MofuBytes | `Vec<u8>` | Base64 |
| `emoji` | string | String | String | String | string |

`integer` の範囲は ±(2⁵³−1) です。`int32` と `uint32` は範囲制約を追加します。`date` は YYYY-MM-DD、`time` は HH:mm または HH:mm:ss です。`dateTime` は UTC で秒まで必須、ミリ秒は任意です。詳細は[精度の選び方](/docs/values)を参照してください。

## モデルとコレクション [#records]

| Mofu | TypeScript | Swift | Kotlin | Rust |
| --- | --- | --- | --- | --- |
| `array(T)` | `T[]` | `[T]` | `List<T>` | `Vec<T>` |
| `object` | object | struct | data class | struct |
| `variant` | tagged union | enum | sealed interface | enum |
| `enumOf` | string union | enum | enum class | enum |
| `uuid().brand('UserId')` | `Brand<'UserId'>` | UserId | UserId | UserId |

## 同値性と順序 [#equality]

`sameValue` はモデルの意味を比較します。`"09:00"` と `"09:00:00"` は同じ時刻です。UUID では大小を区別しません。通常の文字列は Unicode スカラー列で比べるので、合成済み文字と結合文字列は異なる場合があります。配列の順序は保持し、バイト列は内容で比較します。

`orderBy` はスカラー項目を、欠落・null・値の順に並べます。文字列は Unicode スカラー順、金額は数値順です。各言語の比較関数を生成するには `ordering: true` を指定します。

## 保証の範囲 [#limits]

正しい Unicode と重複キーのない JSON が前提です。外部入力には解析前にサイズと深さの上限を設けます。処理系やドライバーがすでに行った丸めは元に戻せません。SQLite・Protobuf の対応は[実証実験](/benchmarks#precision)の段階です。
