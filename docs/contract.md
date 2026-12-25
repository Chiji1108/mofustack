# 4言語の検証仕様

[導入](../README.md) · [共通型](types.md) · [文字列・絵文字](text.md) · [Forms](forms.md) · [編集画面](editors.md) · [宣言と生成物](../examples/workshop) · [共通テスト](../tests/vectors.ts)

## 検証の入口

```ts
import { Profile } from './mofu.schema.ts'

const value = Profile.create({ name: 'Ada', bio: null })
const result = Profile.safeParse({ name: 'Ada', age: null, bio: null })
if (!result.success) console.log(result.error.issues[0])
// { path: ['age'], code: 'not_nullable', message: 'Expected a non-null value.' }
```

`create` は型付き入力、`parse` は未知の入力に使います。どちらも検証した新しい値を返し、失敗時は `ValidationError` を投げます。`safeParse` は `success` で分岐できる結果、`validate` は違反の一覧を返します。モデルの `fields.name.validate(value)` はパスにフィールド名を付けます。宣言を再利用する `shape.name` と用途が異なります。

モデル、フォーム、個別のフィールド、ローカルの検証器は [Standard Schema v1](https://standardschema.dev/schema) に対応します。入力型は `Input<typeof S>`、出力型は `Infer<typeof S>` です。ライブラリの利用側に `S` をそのまま渡せます。[TanStack Form](../tests/schema.test.ts) では次のコードと、配列内の項目へのエラー割り当てを検証します。[数値欄が文字列のフォーム](../tests/workshop.test.ts) も直接渡せます。TanStack Form が保持する値は入力のままです。保存時に `EventForm.parse(form.state.values)` で型付きの出力を得ます。

```ts
import { FormApi } from '@tanstack/form-core'

const form = new FormApi({
  defaultValues: Profile.parse({ name: 'Ada', bio: null }),
  validators: { onChange: Profile },
})
```

### モデルの直接生成と編集

| 言語 | モデルの生成 | 項目の確認 | 保存時の確認 |
| --- | --- | --- | --- |
| TypeScript | `const p = Profile.create({ name: 'Ada', bio: null })` | `Profile.fields.name.validate(p.name)` | `Profile.parse(p)` |
| Swift | `Profile(name: "Ada", bio: nil)` | `Profile.Fields.name.validate(p.name)` | `try p.validated()` |
| Kotlin | `Profile(name = "Ada", bio = null)` | `Profile.Fields.name.validate(p.name)` | `p.validated().getOrThrow()` |
| Rust | `Profile { name: "Ada".into(), age: None, bio: None }` | `Profile::NAME.validate(&p.name)` | `p.validated()?` |

ネイティブでは普通のコンストラクター、Swift の可変プロパティ、Kotlin の `copy`、Rust の構造体更新が使えます。編集中は一時的に不正な値を持てます。長さ、範囲、項目間の整合性は `validate()` で確認します。保存やエンコードの直前にも `validated()` を通してください。ID の専用型は生成時点で検証します。

### JSON 入出力

TypeScript は `json(Profile).decode(input)` で JSON の値、`json(Profile).parse(body)` で文書を読みます。送信時も `encode` と `stringify` が出力を再検査します。大きな数、バイナリと正確な時点の [JSON 表現](types.md#型対応表) はモデルの型と異なる場合があります。

ネイティブは `codecs: true` が既定です。デコード時の値検証とモデルの直接検証は同じ制約を使います。`codecs: false` では生成ファイルから JSON の読み書きを省きます。Rust では Serde への依存もなくなります。Kotlin のライブラリは設定によらず kotlinx-serialization-json に依存します。どちらも他言語の VM や外部サービスを呼びません。

| ネイティブ環境 | デコード | 構造化エラー |
| --- | --- | --- |
| [Swift](../examples/profile/native/main.swift) | `try MofuJSON.decode(Profile.self, from: data)` | `catch let error as MofuValidationError` で `error.issues` |
| [Kotlin/JVM](../examples/profile/native/Main.kt) | `Json.decodeFromString(Profile, input)` | `catch (e: MofuValidationException)` で `e.issues` |
| [Rust](../examples/profile/native/main.rs) | `Profile::parse(&value)` に `serde_json::Value` を渡す | `Err(error)` の `error.issues` |

生成ファイルは [言語ごとのライブラリ](../native/README.md) を読み込みます。[追加の手順](quickstart.md#use-native-types-directly)は導入例にあります。Kotlin は生成したコンパニオンオブジェクトを `KSerializer` として渡します。kotlinx-serialization-json はライブラリと一緒に入ります。生成モデルのためのコンパイラープラグインは不要です。アプリに [serialization プラグイン](https://kotlinlang.org/docs/serialization.html)を適用すると、`Json.decodeFromString<Profile>(input)` のように型から読む書き方や、自分の `@Serializable` クラスに生成モデルを入れる書き方も使えます。Rust は [生成した Cargo.toml](../examples/receipt/generated/Cargo.toml) を [パス依存](https://doc.rust-lang.org/cargo/reference/specifying-dependencies.html#specifying-path-dependencies) に追加できます。`mofu-schema` クレートは JSON 有効時に `serde_json` の [float_roundtrip](https://docs.rs/crate/serde_json/latest/features#float_roundtrip) を要求します。`serde_json::from_str::<Profile>` でも検証し、失敗時は Serde の文字列エラーになります。

対象は重複キーのない UTF-8 JSON です。壊れた JSON、デコーダーが表現できない数や不正な Unicode は言語ごとのパーサーで失敗し得ます。これらは共通の検証結果を保証する範囲外です。

Swift では生成したモデルとその配列に `MofuJSON.decode`、[保存済みの値](types.md#保存済みの値を復元する)には `MofuJSON.restore` を使います。たとえば `apiKey` と `apiKey`（後者はケルビン記号）は別の JSON キーです。[実行例](../tests/vectors.json) では先にどちらが出現しても後者に `unknown_key` が付きます。`Codable` の通常の `JSONDecoder` に直接モデルを渡す方法も使えますが、正準等価なキーが同じ辞書で1つにまとまり、両方の存在を検査できない場合があります。

## 省略・null・既定値

| 宣言 | キーなし | `null` | TypeScript 入力 |
| --- | --- | --- | --- |
| `text()` | `required` | `not_nullable` | `x: string` |
| `text().optional()` | 省略 | `not_nullable` | `x?: string` |
| `text().nullable()` | `required` | 保持 | `x: string \| null` |
| `text().nullable().optional()` | 省略 | 保持 | `x?: string \| null` |
| `text().nullable().default('Hi')` | `'Hi'` | 保持 | `x?: string \| null` |

`undefined` をキーの値として明示すると失敗します。`optional()` と `default()` はオブジェクトのフィールドに使います。配列要素に null を許す場合は `array(text().nullable())` です。

```ts
import { boolean, enumOf, object, type Input, type Infer } from '@mofustack/schema'

const Settings = object({
  visibility: enumOf('private', 'team', 'public').default('private'),
  active: boolean().default(true),
})
type Create = Input<typeof Settings>
type Saved = Infer<typeof Settings>

const create: Create = {}
const saved: Saved = Settings.parse(create) // { visibility: 'private', active: true }
const changes = Settings.partial().parse({}) // {}
```

既定値は宣言時に検査する定数です。文字列と書式、絵文字、列挙、真偽、各整数、浮動小数、固定小数、瞬間に指定できます。ブランド付き ID、バイト列、配列、モデル、現在時刻などの関数は対象外です。既定値付きのキーは出力時に必須になります。`int64().default(0n)` の IR には `"0"`、`decimal(10, 2).default('0')` には `"0.00"` が入ります。IR の既定値には正規化済みの JSON 表現を指定します。

保存済みのレコードは [`Wallet.output` と各言語の復元処理](types.md#保存済みの値を復元する) で読みます。`json(Wallet.output).schema.input()` は既定値を持つキーを必須にし、補完用の `default` 注釈を出しません。通常の入力と同じ精度で文字列を受け取ります。

[Wallet の例](../tests/fixtures/mofu.schema.ts) は全フィールドに既定値があります。Swift と Kotlin は `Wallet()`、Rust は `Wallet::default()`、TypeScript は `Wallet.create({})` で直接構築できます。個別の既定値には `Wallet.Defaults.fee`、`Wallet::default_fee()`、`Wallet.shape.fee.fallback` でアクセスできます。Swift と Kotlin は `Defaults` というモデル名が使われている場合だけ `MofuDefaults` を生成します。

### 再利用と部分更新

- `Event.pick('title', 'email')` と `Event.omit('capacity')` は宣言順を保ちます。両方の項目が残る比較だけを引き継ぎます。`extend({ ... })` は新しい項目を追加します。既存項目の置き換えは `omit` で明示します。
- 同じモデルを参照するには `host: Member` や `speakers: array(Member)` と書きます。名前付きで公開したモデルをネイティブ側でも同じ型として参照します。
- `uuid().brand('MemberId')` の `create` には生の文字列と同じ ID 型を渡せます。`BrandInput<'MemberId'>` は別名の ID を型検査で拒否します。出力は `Brand<'MemberId'>` です。`parse` や JSON の文字列から元の型名は判別できません。Swift は `try MemberId(raw)`、Kotlin は `MemberId.parse(raw).getOrThrow()`、Rust は `raw.parse::<MemberId>()?` です。別名の ID と取り違えると型検査で失敗します。
- `variant('kind', { undecided: object({}), studio: object({ room: text() }) })` は `{"kind":"undecided"}` または `{"kind":"studio","room":"A"}` を受け取ります。タグは親が所有し、選択された分岐の追加キーだけを認めます。タグのみの選択肢はインラインの空オブジェクトで表せます。
- `Workshop.omit('id', 'host').partial()` は選択した直下のキーを省略可能にし、直下の既定値を外します。省略時は変更せず、渡した配列と子モデルは丸ごと置換します。`partial` は最後に呼びます。

`WorkshopPatch.applyTo(current, changes)` は許可したキーと値を検査し、変更をマージした新しい Workshop に元のモデルの検証を適用します。終了日を送らず開始日だけ先に進めたときも、保存済みの終了日との矛盾を検出できます。[`diff(WorkshopPatch, before, after)`](types.md#編集したモデルから部分更新を作る) は表現できない変更を検出し、意味が変わった項目だけで更新データを作ります。ネイティブでも差分と適用のメソッドを生成するには、元のモデルと部分更新モデルを両方 export します。

| `notes` の操作 | Swift | Kotlin | Rust |
| --- | --- | --- | --- |
| 省略して維持 | `.missing` | `MofuField.Missing` | `MofuField::Missing` |
| null でクリア | `.value(nil)` | `MofuField.Value(null)` | `MofuField::Value(None)` |
| 文字列に更新 | `.value("new")` | `MofuField.Value("new")` | `MofuField::Value(Some("new".into()))` |

省略と null の両方がある場合だけ `MofuField` を使います。通常の Profile の `age` と `bio` は各言語の nullable 型です。キーが欠落した場合の意味はフィールドごとにデコード・エンコードの両方に反映します。

## 文字列と数値の規則

- `text()` は Unicode スカラー数で数え、正規化も空白除去も行いません。`🐾` は1、`e` と結合アクセントは2、`👩‍💻` は3です。`nonempty()` は空白だけの文字列を受け取ります。
- `integer()` は −9,007,199,254,740,991 から 9,007,199,254,740,991 までの整数です。`150.0` と `1.5e2` は150です。`number()` は有限の binary64 値で、整数も扱えます。デコード前の十進表記や精度は復元できません。金額には `decimal(10, 2)` や最小通貨単位の整数を選べます。[精度と変換](types.md#数と金額)を参照してください。
- `min` と `max` は両端を含みます。文字列と配列には `length(n)` と `nonempty()`、整数には `positive()` と `nonnegative()` も使えます。複数の制約は共通範囲を取ります。矛盾する定義は `DefinitionError` になります。
- `boolean()` は真偽値、`enumOf('draft', 'published')` は列挙した文字列のみ受け取ります。`object` は未知のキーを拒否します。通常のモデルで数値欄への文字列変換は行いません。

### 書式

この表の書式は文字列で入出力し、書式部分は ASCII に限定します。各 OS のメール・URL・暦 API の解釈差を避けるための共通仕様です。到達可能性や所有者は検査しません。

| 宣言 | 受理する範囲 |
| --- | --- |
| `email()` | ローカル部は英数字および一般的な dot-atom 記号で1〜64文字。先頭・末尾・連続のドットは禁止。ドメインは2ラベル以上、数字とドットだけは不可。全体は254文字以内 |
| `url()` | 大文字小文字を問わず HTTP または HTTPS。単一ラベルを含むホスト名または10進 IPv4。ポートは1〜65,535で1〜5桁。空白、ユーザー情報、IPv6、壊れたパーセントエスケープ、複数の `#` は拒否 |
| `uuid()` | [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562) の16進数 8-4-4-4-12 表記。大文字と小文字を許可。バージョンとバリアントの限定なし |
| `date()` | グレゴリオ暦の実在する `YYYY-MM-DD`。年は0001〜9999、うるう年も検査 |
| `time()` | 24時間制の `HH:mm` または `HH:mm:ss`。時刻帯指定なし、秒は00〜59 |
| `dateTime()` | [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) のうち `YYYY-MM-DDTHH:mm:ssZ` または `YYYY-MM-DDTHH:mm:ss.sssZ`。UTC 固定、大文字の T と Z、うるう秒なし |

ホスト名は英数字とハイフンからなる1〜63文字のラベルをドットで区切り、先頭と末尾のハイフンを禁止します。最大253文字です。IPv4 の複数桁の要素に先頭ゼロは使えません。厳密な許可文字集合は [実装](../packages/schema/src/formats.ts) と [期待値](../tests/workshop-vectors.json) にあります。

`hostname`、`ipv4`、`slug`、`ulid`、`base64`、`emoji` と文字列の追加条件は [入力チェック](text.md) にまとめています。ナノ秒とオフセットの入力には [`instant`](types.md#暦日時刻と瞬間) を使います。

### 入力途中の数値

`@mofustack/forms` から `form` を import し、`const EventForm = form(Event)` と書きます。対象を限定するときは `form(Event, 'capacity')` です。`EventForm.from(event)` は文字列の入力を作り、TypeScript では入れ子の編集も元の値から分離します。フォームの出力は Event です。

| 数値フィールド | 空欄 `""` の意味 |
| --- | --- |
| 必須 | `required` |
| `optional()` | 出力キーを省略。`fields.age.parse('')` は TypeScript では `undefined` |
| `nullable()` | 出力に null を設定 |
| 省略と null の両方、または既定値あり | 自動選択の対象外。維持、クリア、既定値への復帰をアプリで区別 |

整数欄は `-?[0-9]+`、数値欄は `-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?` の全文一致です。先頭ゼロは許可します。空白、全角数字、途中の `-` は拒否し、整数に `1.0` と `1e2` は使えません。フォームから数値のゼロに変換した結果は `-0.00` の場合も `0` に揃えます。選択した欄の入力は文字列です。64ビットと任意精度の整数は入力欄で先頭ゼロを許し、JSON は十進文字列の正規表記を要求します。Decimal と instant は[各型の構文](types.md)を使います。ドメインの数値のまま検証するときは `Event` を使います。

## 比較・エラー・翻訳

`.compare('endsOn', '>=', 'startsOn')` は左辺のパスに `compare.gte` と `other: 'startsOn'` を返します。比較は同種の整数（各ビット幅と任意精度を含む）、浮動小数、同じ scale の Decimal、日付、時刻、日時、instant で6演算子を使えます。時刻の省略秒は00、日時の省略ミリ秒は000として比較します。同種の通常文字列と同書式の文字列は `==`、`!=` が使えます。UUID、ホスト名、ULID は ASCII の大小を無視します。ブランド ID、emoji、enum、真偽、バイト列、配列、オブジェクトや選択肢は項目間の `compare` の対象外です。これらの値の差分は [`sameValue` と `changedFields`](types.md#文字列バイト列順序) で判定します。

片方が欠落、null、または不正な場合は比較を飛ばします。別の項目の不正があっても、有効な2項目の比較は実行します。違反はフィールドの宣言順、配列の添字順です。配列長を要素より先に、未知キーを既知のフィールドの後に UTF-16 コード単位順で、比較を最後に宣言順で報告します。スカラーで型、長さ、書式が重なる場合は最初に該当したエラーを返します。

| コード | 意味 |
| --- | --- |
| `required`、`not_nullable`、`unknown_key` | 必須項目の欠落、許可されない null、未定義キー |
| `type.object`、`type.array`、`type.text`、`type.integer`、`type.number`、`type.boolean` | 入力の型または数値欄の構文が不正 |
| `text.minLength`、`text.maxLength`、`text.unicode` | スカラー数の上下限、単独サロゲート |
| `integer.unsafe`、`integer.minimum`、`integer.maximum` | 安全整数の範囲外、指定された上下限 |
| `number.minimum`、`number.maximum`、`array.minItems`、`array.maxItems` | 数値や配列の要素数の上下限 |
| `enum.value`、`variant.tag` | 列挙値またはタグが未定義。候補を `expected` に示す |
| `format.email`、`format.url`、`format.uuid`、`format.date`、`format.time`、`format.dateTime` | 書式違反 |
| `text.trimmed`、`text.startsWith`、`text.endsWith`、`text.includes` | 余分な空白、接頭辞・接尾辞・部分文字列の条件違反 |
| `format.emoji`、`format.hostname`、`format.ipv4`、`format.slug`、`format.ulid`、`format.base64` | 絵文字・追加書式の違反 |
| `type.bigint`、`integer.syntax`、`int64.range`、`uint64.range`、`wide.minimum`、`wide.maximum` | 大きな整数のモデル型、構文、型の範囲、宣言の上下限 |
| `decimal.syntax`、`decimal.precision`、`decimal.scale`、`decimal.minimum`、`decimal.maximum` | 十進構文、整数部の桁数、余分な小数桁、宣言の上下限 |
| `instant.syntax`、`instant.range` | 日時の表記または UTC 変換後の範囲 |
| `type.bytes`、`bytes.base64`、`bytes.minLength`、`bytes.maxLength` | バイト列のモデル型、JSON の Base64、バイト数の上下限 |
| `json.syntax`、`codec.decode`、`codec.encode`、`codec.lossy` | TypeScript の JSON パーサーとアプリ用の双方向変換 |
| `compare.lt`、`compare.lte`、`compare.gt`、`compare.gte`、`compare.eq`、`compare.ne` | 指定した関係を満たさない |

`path` のルートは `[]`、ネストした項目は `['sessions', 0, 'speakers', 0, 'name']` のようになります。上下限違反には `limit`、大きな整数と Decimal の値の上下限には `exactLimit`（Rust は `exact_limit`）、比較には `other`、リテラルの条件には `expected` が付きます。列挙値とタグの `expected` は、使える値を `draft, paid` のようにつないだ文字列です。表示文は機械判定に使いません。

```ts
import { formatIssue } from '@mofustack/schema'

for (const issue of EventForm.validate(draft)) {
  console.log(formatIssue(issue, 'ja'))
  console.log(formatIssue(issue, { 'integer.maximum': '定員は{limit}名までです。' }))
}
```

英語と日本語の標準文は[一つのカタログ](../packages/schema/src/messages.ts)で管理します。`{limit}`（`exactLimit` にも対応）、`{other}`、`{expected}` を含むテンプレートを指定できます。Swift と Kotlin は `issue.message` に `template` を渡し、Rust は `issue.format(...)` を使います。UI の項目名が必要なら `path` と `other` から画面の辞書を引きます。

業務上の検査は `EventForm.refine(e => e.capacity <= 10, Event.fields.capacity.issue('app.room', 'Room full'))` のように保存直前に追加できます。Swift と Kotlin は `draft.validated { ... }`、Rust は `draft.validated_with(...)` に検査済みのモデルを受け取る関数を渡し、追加の違反を返します。共通検証に成功したときだけ呼ばれます。JavaScript の関数は IR へ出力できません。共通化する規則には宣言と4言語のテストを追加します。

## IR v3

[生成された IR](../examples/workshop/generated/schema.ir.json) は `version: 3`、`models`、`inputs` を持ちます。モデルと入力定義は名前順、フィールドと比較は宣言順です。`optional` はキーの省略可否、`nullable: true` は値の null 許可です。型参照は `kind: 'ref'` と `name`、部分更新の適用先は `patchOf`、選択肢は `variant`、項目の比較は `checks`、文字列入力の対象は `textFields` に記録します。十進数は `precision` と `scale`、正確な上下限は文字列、絵文字は `version` と `allowUnqualified`、文字列の追加条件は `tests` に記録します。

```ts
import { toIR, parseIR, jsonSchema } from '@mofustack/schema/ir'
import * as app from './mofu.schema.ts'

const ir = parseIR(JSON.parse(JSON.stringify(toIR(app))))
const model = ir.models.find(m => m.name === 'Workshop')
if (model) console.log(jsonSchema(model.schema, 'draft-2020-12', 'input', ir.models))
```

`parseIR` は未知のバージョン、未対応のプロパティ、未解決・循環参照、衝突するブランド、矛盾した制約、元モデルと合わないパッチを拒否します。旧 v1・v2 文書は TypeScript 宣言から再生成します。ORM や Sync の保存先、権限、競合解決を IR に埋め込みません。

### JSON Schema 出力

[Standard JSON Schema](https://standardschema.dev/json-schema) の `json(S)['~standard'].jsonSchema.input({ target })` と `.output({ target })` は JSON の表現を記述します。短縮形 `json(S).schema.input()` と `.output()` は既定で Draft 2020-12 を使い、 `draft-07`、`draft-2020-12` を受け取ります。CLI は入力用の Draft 2020-12 を出力します。入力で省略できる既定値付きのキーは出力で必須になります。投影に `properties`、`required`、`additionalProperties: false`、`enum`、`const`、`oneOf`、`items`、長さ・範囲、参照・定義を使います。

`default` は一般の処理系で補完を保証しません。[format](https://json-schema.org/draft/2020-12/json-schema-validation) の検査も処理系の設定に依存します。`x-mofu-type`、`x-mofu-format`、`x-mofu-text`、`x-mofu-brand`、`x-mofu-checks` に固有情報を残します。汎用バリデーターだけでは書式の細部、比較、エラー順、入力変換は再現できません。フォームとローカル関数は投影対象外です。任意の JSON Schema の取り込み、ユーザー指定の正規表現、変換コードの移植、再帰モデル、地域別のタイムゾーン解決は未対応です。

## CLI

`mofu init` で [テンプレート](../examples/profile) を作成します。`mofu generate [--config FILE] [--check]` は既定で `mofu.config.ts` を読みます。パスは設定ファイルからの相対指定です。

```ts
import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  schema: 'mofu.schema.ts',
  outDir: 'generated',
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
  codecs: true,
  ordering: false,
  kotlinPackage: 'dev.mofustack.generated',
  rustCrate: 'mofu-models',
})
```

- `schema` に `contract.ir.json` を指定すると宣言を実行せずに IR から生成できます。設定ファイル自体は信頼する TypeScript を使います。宣言と設定の相対 import は、拡張子を省いた `./order` やコンパイル後の名前の `./order.js` でも `order.ts` を読み込みます。アプリの `package.json` の `type` は問いません。`tsconfig.json` の `paths` の別名は解決しません。IR の入力と出力は別のパスにしてください。`targets: []` で IR だけを生成できます。
- ランタイムの名前付き export は非 nullable のオブジェクト、列挙型、タグ付き選択肢、同名のブランド、入力定義です。共有する型の export と非公開の補助定数も使えます。型検査は `tsc` で別途行います。
- モデル名は ASCII の PascalCase、ネイティブ生成用の項目、タグ名、列挙値は lowerCamelCase です。列挙値には `USD` のような英大文字から始まる英大文字と数字のコードも使用できます。JSON では大文字を維持し、生成する識別子は Swift の `usd`、Kotlin の `USD`、Rust の `Usd` です。`USD` と `usd` の併用など、変換後の名前が重なる場合は生成時にエラーになります。入れ子は親とフィールド名、配列では `Item` を連結します。生成コードが使う `String` や `Copy` などの型名、Rust の snake_case 変換後に重複する名前はエラーになります。列挙値の `self` と `allCases`、タグの値の `self`、`mofuType` のように `mofu` に大文字が続くフィールド名も使えません。Swift では生成メソッドや `Hashable` と衝突する `validate`、`validated`、`hashValue` にプロパティ参照時だけ末尾 `_` が付きます。
- Rust は `models.rs` と公開不可の `Cargo.toml` を生成します。名前は既定で `mofu-models` です。複数の出力を同じワークスペースで使うときは別々の `rustCrate` 名を指定します。依存は CLI と同じ版の `mofu-schema` だけです。`rustCrate: null` でソース1ファイルに絞る場合は、[生成する Cargo.toml と同じ依存](../examples/receipt/generated/Cargo.toml)を利用側に書きます。`codecs: false` では `default-features = false` を指定し、Serde を外します。
- 出力を複数に分けても共通の型は1つです。Swift ではモジュール、Kotlin では `kotlinPackage` を出力ごとに分けます。同じ Swift モジュールに入れる場合はファイル名が重ならないようにします。
- `ordering: true` を指定すると、検証済みのモデルをスカラー項目で整列する関数も生成します。`codecs` とは独立です。入力定義を公開しなければ編集状態のコードは生成されません。
- `--check` は予定ファイルと実ファイルを比較し、正常時0、古い・欠落・不要な出力で1、定義や設定の誤りで2を返します。生成器自身は検査中に書き込みません。読み込む TypeScript の副作用には注意してください。
- `.mofu.json` は出力一覧とハッシュを持つ管理用ファイルで、文書形式のバージョンは1です。通常の生成では変更のある出力だけを置き換えます。管理外のファイルと衝突した場合や、削除予定の出力にローカル編集がある場合は停止します。現役の生成ファイルを手で編集すると再生成で上書きされます。

```text
mofu  member info.ts:4:16  text(...).email is not a function. Import email from '@mofustack/schema' and use email() directly.
mofu  mofu.schema.ts:5:25  integer().max() has a minimum of 0 above its maximum of -1. Lower the minimum or raise the maximum.
```

```text
stale  generated/Models.kt
missing  generated/models.rs
Run mofu generate to refresh the outputs.
```

## Verification

`npm run verify` は [Profile](../examples/profile) の単独コンパイルと実行、[Workshop](../examples/workshop) の直接操作、[テスト専用モデル](../tests/fixtures/mofu.schema.ts) の JSON 入出力、[導入例](quickstart.md) の実行を確認します。初回ビルドでは Gradle と Cargo が依存を取得します。

- [基本](../tests/vectors.json) 80件、[複合モデル](../tests/workshop-vectors.json) 149件、[フォーム](../tests/form-vectors.json) 54件に加え、[正確な値](../tests/values/vectors.json) 136件、[文字列](../tests/text-vectors.json) 158件、[絵文字](../tests/unicode/cases.ts) 10,540件の計11,117件に、独立に用意した期待値を使います。成功時は検証後の値、失敗時はパス、コード、制約値、比較相手、リテラル、順序を照合します。フォームでの JSON はテストデータの受け渡し専用です。`Schedule` は同名の日付欄を親と子で使い、直接構築した値の違反とデコード時の違反が同じになることを照合します。
- [追加の組み合わせ](../tests/vectors.ts) は TypeScript を比較基準とし、Profile の2,530通り、書式の3,833通り、正確な値の2,915通りをネイティブ側と照合します。入力順が異なる JSON オブジェクトは同じとみなします。金額の丸めと時点のミリ秒変換には [独立した整数計算](../tests/values/conversions.ts) で求めた258件を使います。さらに [binary64 の各指数](../tests/values/binary64.ts) の16,376件を `ReceiptPatch` で往復し、合計で各言語37,029件を処理します。
- [直接操作](../tests/direct) は通常の構築、入力の修正、フィールドのエラー取得、独自検査、ID、ネストしたエラー、明示 null、マージ後の失敗も検査します。Swift と Kotlin はコーデック有無の双方で実行します。Rust は Serde を含まないバイナリと Serde 付きバイナリを別々に検査します。
- [2つの出力を使うアプリ](../tests/two-outputs)で、別々に生成したモデルのエラーを同じ `MofuIssue` として扱えることを確認します。
- [ID の型違い](../tests/compile-fail) を含むコードを Swift、Kotlin、Rust でコンパイルし、意図した型エラーで拒否されることを確認します。[TypeScript](../tests/workshop-types.ts) は `@ts-expect-error` で同じ間違いを検査します。

`npm run test:types` は TypeScript 5.9.3 と 6.0.3 を `.build/ts-compat` にインストールし、プロジェクトで使う 7.1.2 と合わせて [利用側の型テスト](../tests/tsconfig.types.json) を実行します。モジュール解決は NodeNext と Bundler の両方で、推論された型とコンパイル時に拒否したい入力を検査します。

`npm run test:features` は [生成機能ごとのテスト](../scripts/check-features.mjs) を起動し、モデルを絞って JSON の有無を個別にコンパイルします。生成コードが使う型名と各言語の予約語を宣言に使っても、コンパイルできるか、生成前にエラーになることも確かめます。`npm run verify:interop` は [別プロジェクト](../experiments/interop/README.md) の SQLite・Protobuf 往復、新旧の版の共存、Rust の浮動小数点の読み取り設定による差を確認します。

検証環境は macOS arm64、Node.js 26.15.1、npm 11.21.3、TypeScript 7.1.2、Swift 6.4.4、JDK 25、Gradle 9.9.4、Kotlin/JVM 2.4.21、kotlinx.serialization 1.13.0、Rust 1.99.1 です。ライブラリは Kotlin 2.3.20 と Rust 1.100.1 からも使えることを確認しました。[ライブラリの表](../native/README.md)にある Swift 6.1 と Rust 1.88 は言語機能から決めた下限で、その版での実行は未確認です。Node.js 24.23.0 では [ローカルの `.tgz` からのオフライン導入](quickstart.md#use-the-local-packages)と CLI のテストを実行し、Profile、Workshop、Receipt の生成物が Node.js 26.15.1 とバイト単位で一致することを確認しました。画面は [専用のテスト](editors.md) で確認します。実機、他の OS、パッケージ配布環境の動作は未検証です。
