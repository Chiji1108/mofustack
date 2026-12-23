# 共通型と精度の選び方

[TypeScript で試す](values.md) · [4言語の検証仕様](contract.md) · [文字列と絵文字](text.md) · [入力と編集](forms.md) · [実際の保存・転送実験](../experiments/interop/README.md)

予約アプリなら、人数には `integer()`、日程には `date()` と `time()`、決済の記録時刻には `instant()`、金額には `decimal(10, 2)` を使えます。サーバーが全域の符号なし64ビット ID を発行する場合にだけ、ID を `uint64()` にします。保存先の都合で全項目に文字列や大きな整数を選ぶ必要はありません。

## 境界ごとに決めること

1. 宣言と [IR v3](../examples/receipt/generated/schema.ir.json) が、値の集合、精度、比較、制約、欠損の意味を決めます。列名、タグ番号、画面の状態はモデルの意味に含めません。
2. `Model.create(input)` は `Input<typeof Model>` を受け取り、`Model.parse(input)` は `unknown` を受け取ります。どちらも同じ規則で検査し、既定値を補い、型ごとに正規化します。`Infer<typeof Model>` がアプリで扱う型です。入れ子も同じ規則です。
3. `json(Model)` が通常の JSON とモデルの間を変換します。`JsonInput` は受信する値、`JsonOutput` は送信する値です。文字列全体には `parse` と `stringify`、すでにパースした値には `decode` と `encode` を使います。送信も検査し、出力で必須のキーを欠いた値は拒否します。
4. 入力途中の文字列は [Forms](forms.md) や `textInput` に分離します。アプリ固有の変換は `codec`、精度を落とす操作は [明示的な関数](values.md#make-a-conversion-intentional) にします。
5. 保存・転送を追加するときに、アダプターが対象の宣言を扱えるか診断します。対応できないときはフィールドのパスと型を示します。暗黙の丸め、切り詰め、未知の型の文字列化はしません。

## 型対応表

右端の2列は [独立した実験](../experiments/interop/plan.ts) の設計です。`●` は Receipt の実データで両方を往復した行です。`emoji()` は [v2 への移行試験](../experiments/interop/upgrade.ts) で往復しました。`△` は設計候補または一部の検査のみで、実験の対象外です。ORM・Sync の API と互換性を約束する表ではありません。Kotlin は JVM 版です。

| 宣言 | TypeScript 出力 | Swift | Kotlin | Rust | JSON | SQLite | Protobuf |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ● `text()` | `string` | `String` | `String` | `String` | 文字列 | TEXT | string |
| ● `boolean()` | `boolean` | `Bool` | `Boolean` | `bool` | 真偽値 | INTEGER 0/1 | bool |
| ● `integer()` | `number` | `Int64` | `Long` | `i64` | 整数値 | INTEGER | int64 |
| △ `int32()` / `uint32()` | `number` | `Int64` | `Long` | `i64` | 整数値 | INTEGER | int64 |
| ● `int64()` | `bigint` | `Int64` | `Long` | `i64` | 十進文字列 | INTEGER | int64 |
| ● `uint64()` | `bigint` | `UInt64` | `ULong` | `u64` | 十進文字列 | 8バイトの BLOB | uint64 |
| ● `bigInteger()` | `bigint` | `MofuBigInteger` | `BigInteger` | `MofuBigInteger` | 十進文字列 | TEXT | string |
| ● `number()` | `number` | `Double` | `Double` | `f64` | 有限数 | REAL | double |
| ● `decimal(24, 2)` | `Decimal<24, 2>` | `MofuDecimal24x2` | `MofuDecimal24x2` | `MofuDecimal<24, 2>` | 固定小数文字列 | TEXT | string |
| ● `date()` / `time()` | `string` | `String` | `String` | `String` | 暦日 / 現地時刻 | TEXT | string |
| △ `dateTime()` | `string` | `String` | `String` | `String` | UTC 文字列 | TEXT | string |
| ● `instant()` | `Instant` | `MofuInstant` | `MofuInstant` | `MofuInstant` | UTC ナノ秒文字列 | TEXT | Timestamp |
| ● `uuid().brand('ReceiptId')` | `Brand<'ReceiptId'>` | `ReceiptId` | `ReceiptId` | `ReceiptId` | 文字列 | TEXT | string |
| ● `emoji()` | `string` | `String` | `String` | `String` | 文字列 | TEXT | string |
| △ その他の文字列書式 | `string` | `String` | `String` | `String` | 文字列 | TEXT | string |
| ● `bytes()` | `Uint8Array` | `Data` | `MofuBytes` | `Vec<u8>` | 標準 Base64 | BLOB | bytes |
| ● `enumOf(...)` | 文字列リテラルの和 | enum | enum class | enum | 文字列 | TEXT | string |
| △ `array(T)` | `T[]` | `[T]` | `List<T>` | `Vec<T>` | 配列 | 順番付き子表 | repeated と存在を示す外側の message |
| △ `object(...)` の入れ子 | オブジェクト | struct | data class | struct | オブジェクト | 子表 | message |
| △ `variant(...)` | タグ付きの和 | enum | sealed interface | enum | タグと値の平坦なオブジェクト | タグと分岐の列・子表 | oneof |

`enumOf` はラベルを保存します。列挙の並び順を保存値にすると並べ替えで意味が変わるためです。`brand` は型の取り違えを防ぎます。保存表現と制約は基底の文字列に従います。独自クラス、通貨の計算規則、任意の JavaScript 関数は自動生成の対象外です。

## 正確さの基準

往復で守るのは **検証された型の意味** です。`sameValue(Model, before, after)` を基準にします。JSON の空白、キー順、数値リテラルや Protobuf のバイト順は同一である必要がありません。[Protobuf のシリアライズ順序](https://protobuf.dev/programming-guides/serialization-not-canonical/) にも依存しません。署名対象や原文の復元が必要なら元データを別に保持します。

### 数と金額

- `integer` は ±(2⁵³−1) までです。`1`、`1.0`、`1e0` は同じ整数です。`int32` と `uint32` はそれぞれ −2³¹…2³¹−1、0…2³²−1 の制約を付けた `integer` です。宣言上の制約を重ねても範囲は広がりません。
- `int64` は −2⁶³…2⁶³−1、`uint64` は 0…2⁶⁴−1 です。`bigInteger` は各ランタイムと入力資源の範囲で任意精度です。JSON で受け付けるのは `0` または先頭ゼロのない十進整数の文字列です。`+`、`-0`、指数、小数点は不可です。上下限は `.min(0n)` のように指定し、IR と `issue.exactLimit` は十進文字列を使います。
- `number` の意味は有限の IEEE 754 binary64 です。`0.1 + 0.2` と `0.3` の差は保持し、許容誤差による同値判定は行いません。正負のゼロは同値で、符号ビットを保証しません。NaN と無限大は拒否します。整数としての精度や入力文字列の桁数は保証しません。Rust の標準経路には `serde_json` の `float_roundtrip` を有効にする[生成済みのクレート](../examples/receipt/generated/Cargo.toml)を使います。[16,376件の実験](../experiments/interop/README.md#浮動小数点の読取精度)と [SQLite の浮動小数点の注意事項](https://www.sqlite.org/floatingpoint.html)も参照してください。
- `decimal(p, s)` の `p` は1〜1000、`s` は0〜`p` です。整数部の有効桁は最大 `p−s`。任意の負号、1桁以上の整数部、任意の小数点と1桁以上の小数部を ASCII で書きます。先頭の余分なゼロと指定桁を超えるゼロを除去し、指定桁まで補います。`decimal(5, 2)` は `"1.0"` と `"001.000"` を `"1.00"`、`"-0"` を `"0.00"` にします。`"1.001"` と `"1e0"` は拒否します。`.min('0').max('999.99')` の境界も正確な文字列です。
- TypeScript では `unscaled` で係数を `bigint` に、`fromUnscaled` で元の精度とスケールに戻せます。Swift と Rust は任意精度の符号付き十進係数を保持します。Kotlin は `BigDecimal` と `BigInteger` を利用します。生成型は検査、比較、係数の入出力を提供します。大数演算全般の実装は含みません。
- 金額は通貨と単位の情報が必要です。[Receipt](../examples/receipt/mofu.schema.ts) は通貨を別フィールドに持ちます。通貨別の小数桁、丸めの単位、為替レートは業務側で決めます。決済時には `roundDecimal(raw, Receipt.shape.price, 'halfEven')` のように丸めと適用する制約を指定します。`roundDecimal(raw, 2, 'halfEven')` なら桁数だけを指定した中間の文字列を取得できます。

### 暦日・時刻と瞬間

- `date` は暦日、`time` は地域未指定の時刻です。`"09:00"` と `"09:00:00"` は同値で表記を保持します。`dateTime` は秒またはミリ秒単位の UTC 文字列です。秒の末尾に `.000` を書いても同値です。詳細は[書式](contract.md#書式)にあります。
- `instant` は [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339.html) の部分集合を入力にします。実在する暦日、`T`、必須の秒、任意の1〜9桁の小数秒、`Z` または `±HH:mm` が必要です。時は00〜23、分と秒は00〜59です。うるう秒、未知のオフセット `-00:00`、入力または UTC で年が0001〜9999の外になる値は拒否します。大文字の `T` と `Z` を使います。
- `2028-03-01T08:00:00.1+09:00` は `2028-02-29T23:00:00.100000000Z` になります。保持するのは Unix 時間での瞬間です。入力時のオフセットや地域名は失われます。オフセットそのものが必要なら別の項目に残します。`MofuInstant` は整数秒と0〜999,999,999のナノ秒を扱い、Kotlin の値は `java.time.Instant` で取得できます。[Timestamp](https://protobuf.dev/reference/protobuf/google.protobuf/#timestamp) と同じく、紀元の1ナノ秒前は秒 −1、ナノ秒 999,999,999 です。
- 毎週の現地予定には `date`、`time`、IANA 地域名を別々に持ち、夏時間の重複・欠落時刻や時差データの版をアプリ側で扱います。経過時間には単位を明記した `int64` などを使えます。暦の「1か月」と経過秒数、TZDB を要する解決処理は将来の独立した型・変換の候補です。

### 明示的に精度を変える

`halfEven` はちょうど中間なら末尾が偶数になる方、`halfAway` は中間ならゼロから遠い方に寄せます。`truncate` は符号によらずゼロ方向に余分な桁を捨てます。たとえば小数2桁で `-0.005` は順に `0.00`、`-0.01`、`0.00` です。繰り上がりが型の範囲を超えた場合は `decimal.precision` です。ネイティブの型単体では総桁数と小数桁を検査します。項目固有の `min` や `max` はフィールドまたはモデルで検査します。

時点をミリ秒にする場合、`1969-12-31T23:59:59.999999999Z` は正確に表せません。すぐ前のミリ秒に寄せることを選ぶと Unix ミリ秒 −1 になります。数値をミリ秒へ丸めてから元のナノ秒に戻すことはできません。

| 利用例 | 小数の偶数丸め | 正確なミリ秒 | 過去方向へ切り捨て |
| --- | --- | --- | --- |
| [TS](../examples/receipt/main.ts) | `roundDecimal(raw, Receipt.shape.price, 'halfEven')` | `toDate(t).getTime()`、精度不足は RangeError | `toDate(t, { precision: 'floor' })` |
| [Swift](../examples/receipt/native/main.swift) | `try MofuDecimal24x2.rounded(raw, .halfEven)` | `t.exactEpochMilliseconds` は `Int64?` | `t.floorEpochMilliseconds` |
| [Kotlin](../examples/receipt/native/Main.kt) | `MofuDecimal24x2.rounded(raw, MofuRounding.HALF_EVEN)` | `t.exactEpochMilliseconds` は `Long?` | `t.floorEpochMilliseconds` |
| [Rust](../examples/receipt/native/main.rs) | `MofuDecimal::<24, 2>::rounded(raw, MofuRounding::HalfEven)?` | `t.exact_epoch_milliseconds()` は `Option<i64>` | `t.floor_epoch_milliseconds()` |

ミリ秒から戻すには `fromDate`、`try MofuInstant(epochMilliseconds: n)`、`MofuInstant.ofEpochMilli(n)`、`MofuInstant::from_epoch_milliseconds(n)` を使います。0〜999,999,999ナノ秒の余りを含む元の瞬間を保つ場合は秒とナノ秒のまま、または TypeScript の `epochNanoseconds` と `fromEpochNanoseconds` を使います。

### 文字列・バイト列・順序

- `text` は Unicode スカラー列をそのまま比較します。`é` と `e` + U+0301 は異なります。[Unicode 正規化](https://www.unicode.org/reports/tr15/) や言語ごとの照合規則を暗黙に適用しません。Swift の通常の文字列比較と異なる場合があります。
- `uuid`、`hostname`、`ulid` は ASCII の大文字小文字を無視して比較し、元の綴りを保持します。ブランドを付けると前2つは小文字、ULID は大文字に統一します。他の文字列は指定した書式の検証後もそのままです。[絵文字の異体字と変換](text.md)も参照してください。
- `bytes` はバイト単位の長さと内容です。TypeScript のパースは入力のバッファをコピーし、Kotlin の `MofuBytes` は出し入れでコピーします。JSON だけ [RFC 4648 第4節](https://www.rfc-editor.org/rfc/rfc4648.html#section-4) の標準アルファベット、必要な `=`、ゼロの未使用ビットを要求します。空は空文字列です。`base64()` で検証した文字列とは型も順序も異なります。
- `compareValues` はスカラーの昇順、`orderBy(Model, 'field')` は検証済みモデルのフィールド比較です。欠落 < null < 値、false < true、数値は数の大小、文字はスカラー順、バイト列は符号なしの辞書順です。日付と時刻は上記の意味に従います。等値時に端末間で決まった順が必要なら一意な ID を第2キーにします。ロケール別の表示順は別の処理です。
- `sameValue` は配列では順序、オブジェクトではキーの有無、選択肢ではタグと中身も調べます。`changedFields` は意味が変わった直下のキーを宣言順に返します。配列・オブジェクト全体の大小比較は提供しません。

| 検証済みレコード | TypeScript | Swift | Kotlin | Rust |
| --- | --- | --- | --- | --- |
| 同値 | `sameValue(Receipt, a, b)` | `a.sameValue(as: b)` | `a.sameValueAs(b)` | `a.same_value(&b)` |
| 差分 | `changedFields(Receipt, a, b)` | `b.changedFields(from: a)` | `b.changedFields(a)` | `b.changed_fields(&a)` |
| タイトルで整列 | `rows.sort(orderBy(Receipt, 'title'))` | `rows.sorted(by: Receipt.OrderBy.title)` | `rows.sortedWith(Receipt.OrderBy.title)` | `rows.sort_by(Receipt::by_title)` |

ネイティブの整列関数は [`ordering: true`](../examples/receipt/mofu.config.ts) で生成します。判定の前に編集済みレコードを検査してください。標準の `==`、構造体の自動比較や JSON 文字列比較を共通の判定に使わないでください。Swift のモデルは `Hashable` なので、`Set` や `NavigationLink(value:)` にそのまま渡せます。この場合の一致は `==` に従います。

## 欠損・部分更新・新旧の共存

[省略と null](contract.md#省略null既定値) は独立です。省略はキーなし、null は値です。`""`、`0`、`false`、空バイト列も値です。宣言した既定値は完全な入力の欠落時だけ補います。出力には既定値を含め、将来の既定値変更で過去の値を再解釈しないようにします。

`int64().default(0n)` や `decimal(10, 2).default('0')` のように、[数値の精度を保ったまま既定値を指定](values.md#start-with-exact-defaults)できます。現在時刻や採番は生成時にアプリで一度決め、その値を送ります。

`Receipt.omit('id').partial()` は直下の既定値を外します。更新の省略は維持、値は置換、`null` は nullable な項目のクリアです。現在の値を「キーなし」に戻す操作はこの3状態では表しません。必要なら削除専用の操作を別に設計します。保存前に `applyTo` がマージ後の全体を再検査します。更新の衝突解決は含みません。

IR の版、アプリの転送形式の版、Unicode データの版は独立です。現在のモデルは未知キーを拒否します。旧クライアントが未知の項目を消したまま書き戻すことを防ぐため、実験ではタグを固定し、未対応の転送版を解釈せずに止めます。[実際に2つの版で中継](../experiments/interop/README.md#新旧の読み手で同じメッセージを扱う)すると、旧版の ProtoJSON や prost を通した再出力では新しい項目が消えました。新版で既存の値に旧版の部分更新だけを反映すると、新しい項目はどちらも残りました。

### 編集したモデルから部分更新を作る

[Receipt の例](../examples/receipt) では `ReceiptPatch = Receipt.omit('id').partial()` を宣言しています。フォームから得た値や直接編集したモデルを `after`、編集前を `before` とします。

| 環境 | 差分を作る | 反映して全体を検査する |
| --- | --- | --- |
| TypeScript | `diff(ReceiptPatch, before, after)` | `ReceiptPatch.applyTo(before, patch)` |
| Swift | `try ReceiptPatch.diff(from: before, to: after)` | `try patch.applying(to: before)` |
| Kotlin | `ReceiptPatch.diff(before, after).getOrThrow()` | `patch.applyTo(before).getOrThrow()` |
| Rust | `ReceiptPatch::diff(&before, &after)?` | `patch.apply_to(before)?` |

両方の値を検査したうえで、意味が異なる直下の項目だけを含めます。子モデルや配列内に変更があれば、その項目全体を含めます。適用結果は `sameValue` の意味で `after` と同一になります。たとえば `09:00` と `09:00:00` は同じ時刻なので、元の表記を維持します。

- `patch.excluded` は対象外の変更です。たとえば別の ID のレコードを渡したときに `id` で止めます。
- `patch.unset` は、かつてあったキーがなくなった状態です。キーを省略して送っても元の値が残るため、そのまま送信できません。項目が nullable なら、明示的な `null` にする操作は表せます。

いずれも該当するすべての項目を宣言順に報告します。適用先の値が編集前から変わった場合の競合解決や、並行した更新の調停は行いません。[4言語の実験](../experiments/interop/README.md) では9回の編集ごとに、各言語が作った差分、送信後の内容、適用結果を照合します。

### 保存済みの値を復元する

たとえば通貨が `.default('usd')` なら、新規入力で通貨を省くと USD になります。一方、既存の支払いの通貨が消えていた場合は、USD と決めて読み戻すと金額の意味を取り違えるおそれがあります。復元時は次の入口を使います。

| 環境 | 新しい入力 | 既に保存・転送した値 |
| --- | --- | --- |
| TS ドメイン値 | `Receipt.parse(row)` | `Receipt.output.parse(row)` |
| TS JSON | `json(Receipt).parse(body)` | `json(Receipt.output).parse(body)` |
| Swift Data | `try MofuJSON.decode(Receipt.self, from: data)` | `try MofuJSON.restore(Receipt.self, from: data)` |
| Kotlin JsonElement | `Receipt.parse(item)` | `Receipt.restore(item)` |
| Rust serde_json::Value | `Receipt::parse(&value)?` | `Receipt::restore(&value)?` |

復元時は既定値が付いた項目の欠落を `required` とします。配列内や判別タグで選んだ子モデルにも適用します。通常の省略可の項目、明示 null の条件、各スカラーの入力と正規化は同じです。たとえば小数の `"1.5"` 自体を拒否する処理は入りません。データベースに固定桁で入っていることも必須なら、[実験のアダプター](../experiments/interop/adapters.ts) のように元の列値と照合します。

Swift は `MofuJSON.restore([Receipt].self, from: data)` で配列を読めます。Kotlin と Rust ではそれぞれの JSON 要素を `restore` に渡します。ネイティブの復元は `codecs: true` のときに使えます。TypeScript の `.output` は検証用のパーサーです。スキーマファイルからは元のモデルをエクスポートしてください。

## 保証が始まる位置

- 検査に渡す以前にドライバーが変換した値は復元できません。例として JSON 数値を binary64 にする段階で非常に小さい小数部分が消える場合があります。厳密に扱う値は元の入力から文字列で渡します。
- 検査対象は重複キーがない正しい Unicode の JSON と、宣言の型に対応するデータです。オブジェクトのアクセサー、循環参照、プロトタイプ、バッファ共有や列挙されない属性は保存しません。入力サイズと深さの制限は呼び出し側で設けます。
- バリデーションは実行した時点の値に対する保証です。編集できる値は書き出し前に再検査します。JSON の構文エラーは各言語のパーサーに依存します。値の違反は[共通のパスとコード](contract.md#比較エラー翻訳)で扱います。
