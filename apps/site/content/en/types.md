# Type mappings

Read the application types and wire representations side by side. A validated value is the starting point for round-trip guarantees.

## Scalar values [#scalar]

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

`integer` is bounded by ±(2⁵³−1). `int32` and `uint32` add range checks. `date` uses YYYY-MM-DD. `time` uses HH:mm or HH:mm:ss. `dateTime` accepts UTC with seconds and optional milliseconds. [Precision](/docs/values) covers the full integer and time ranges.

## Models and collections [#records]

| Mofu | TypeScript | Swift | Kotlin | Rust |
| --- | --- | --- | --- | --- |
| `array(T)` | `T[]` | `[T]` | `List<T>` | `Vec<T>` |
| `object` | object | struct | data class | struct |
| `variant` | tagged union | enum | sealed interface | enum |
| `enumOf` | string union | enum | enum class | enum |
| `uuid().brand('UserId')` | `Brand<'UserId'>` | UserId | UserId | UserId |

## Equality and order [#equality]

`sameValue` compares model meanings. `"09:00"` and `"09:00:00"` describe the same time. UUID case does not affect equality. Plain text compares Unicode scalar sequences, so composed and decomposed accents can differ. Arrays retain order. Byte arrays compare by content.

For scalar fields, `orderBy` places missing keys before null, then values. It compares text by Unicode scalar order and amounts numerically. Use `ordering: true` for native comparators.

## Limits [#limits]

Use valid Unicode and JSON without duplicate keys. Apply size and nesting limits before parsing untrusted input. Rounding by an earlier parser or driver cannot be undone. SQLite and Protobuf mappings are [experiments](/benchmarks#precision).
