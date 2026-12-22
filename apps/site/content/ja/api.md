# API リファレンス

宣言・検証・値の変換・編集に使う公開 API の一覧です。

## スキーマの宣言 [#builders]

`@mofustack/schema` からインポートします。メソッドをつなげると新しい宣言が返ります。

| 関数 | 受け付ける値 |
| --- | --- |
| `text()` · `boolean()` | それぞれ正しい Unicode 文字列、真偽値。 |
| `integer()` · `int32()` · `uint32()` | 安全整数。後者2つは32ビットの範囲内。 |
| `int64()` · `uint64()` · `bigInteger()` | bigint。先頭2つは符号付き・符号なし64ビット。 |
| `number()` | 有限の倍精度数。 |
| `decimal(p, s)` | 十進文字列。精度は1〜1,000、スケールは0〜p。 |
| `date()` · `time()` · `dateTime()` | 暦日、現地時刻、UTC の日時。 |
| `instant()` | 時差が既知で、小数秒9桁までの日時。 |
| `email()` · `url()` · `hostname()` · `ipv4()` | 共通仕様の ASCII アドレス。 |
| `uuid()` · `ulid()` · `slug()` | ハイフン付き UUID、26文字の ULID、スラッグ。 |
| `emoji(options?)` | 絵文字1個。`allowUnqualified` で公式リストの代替表記も許可。 |
| `base64()` · `bytes()` | 標準 Base64 文字列または Uint8Array。 |
| `enumOf(...values)` | 指定した文字列のいずれか。ネイティブ生成では lowerCamelCase や USD のような大文字のコードを使えます。JSON での表記は変わりません。 |
| `array(item)` · `object(shape)` | 順序付き配列、または宣言したキーだけを持つオブジェクト。省略可能なキーは省略可。 |
| `variant(tag, cases)` | オブジェクトを分岐に持つタグ付きユニオン。 |

## 制約と再利用 [#rules]

| メソッド | 動作 |
| --- | --- |
| `.min(n)` · `.max(n)` | 数値・長さの境界を含む上下限。Decimal は文字列、広い整数は bigint で指定。 |
| `.positive()` · `.nonnegative()` | 整数に対してそれぞれ1以上、0以上。 |
| `.length(n)` · `.nonempty()` | 指定した長さ、または長さ1以上。 |
| `.trimmed()` · `.startsWith(s)` · `.endsWith(s)` · `.includes(s)` | 入力を書き換えない文字列検査。 |
| `.brand(name)` | 文字列に別の ID と区別する型を付与。 |
| `.optional()` · `.nullable()` · `.default(v)` | 省略の許可、null の許可、不変な既定値の補完。 |
| `.pick(...keys)` · `.omit(...keys)` · `.extend(shape)` | 項目の選択、除外、新規追加。 |
| `.partial()` | 部分更新用の宣言。`applyTo(current, changes)` で反映後も検証。 |
| `.compare(a, op, b)` | フィールド間の比較。エラーは `a` に付く。 |

## 検証と型推論 [#parse]

| API | 結果 |
| --- | --- |
| `Input<typeof S>` · `Infer<typeof S>` | 入力と検証後の出力の型。 |
| `S.create(value)` · `S.parse(value)` | 型付きの入力または未知の入力を検証し、失敗時は `ValidationError` を送出。 |
| `S.safeParse(value)` · `S.validate(value)` | `success` を持つ結果、またはエラー一覧。 |
| `S.output` | 既定値のある項目も必須とする保存済みデータ用パーサー。 |
| `S.fields.key` · `S.shape.key` | パス付きの項目パーサー、または再利用できる項目宣言。 |
| `S.refine(predicate, issue)` | 検証後のローカル検査。コードは `app.` で始める。 |
| `formatIssue(issue, locale)` | `en`、`ja` または独自メッセージから表示文を生成。 |

## 変換と変更検知 [#convert]

| API | 結果 |
| --- | --- |
| `json(S)` · `json(S.output)` | [JSON コーデック](/docs/json)。`JsonInput` と `JsonOutput` は通信時の型。 |
| `codec(S, options)` | `decode`・`encode`・任意の `equals` を持つローカル変換。 |
| `normalizeText(raw, ...steps)` | `trim`・`asciiLower`・`asciiUpper` の指定した処理を順番に適用。 |
| `toSafeNumber(n)` · `roundDecimal(raw, scale, mode)` | 安全整数への変換、または明示した丸め。 |
| `unscaled(d)` · `fromUnscaled(n, p, s)` | 固定小数と整数係数の変換。 |
| `epochNanoseconds(t)` · `fromEpochNanoseconds(n)` | 時点と bigint の相互変換。 |
| `toDate(t)` · `fromDate(d)` | JavaScript Date との変換。ミリ秒未満の切り捨ては明示。 |
| `sameValue(S, a, b)` · `changedFields(S, a, b)` | 意味の比較、または変更された直下のキーの一覧。 |
| `compareValues(S, a, b)` · `orderBy(S, key)` | スカラー値の比較、または検証済みモデル用の比較関数。 |
| `diff(Patch, before, after)` | [部分更新](/docs/updates)または表現できない変更のエラー。 |

## フォーム [#forms]

`form(Model, ...keys)` は `@mofustack/forms` から読み込みます。`from` は保存値を下書きに変換し、`edit` と `create` は[エディター](/docs/form-state)を作ります。`set`・`unset`・`update`・`touch`・`report`・`reset`・`commit` は新しい状態を返します。`draft`・`field(key)`・`issues`・`result`・`changedFields`・`saved` から各段階の値を取得します。
