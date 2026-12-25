# Mofu Schema の設計をどう選んだか

## 利用者が最初に書く行

```ts
const Profile = object({
  name: text().min(1).max(50),
  age: integer().min(0).max(150).optional(),
  bio: text().max(500).nullable(),
})
type Profile = Infer<typeof Profile>
```

型、バリデーター、フォーム、生成元で同じ `Profile` を使います。TypeScript の値と型を同名で公開できるため、呼び出し側の import は一つです。複数のモデルがあるときも、名前付き export を列挙すれば生成対象が決まります。

`age` と `bio` の書き分けで3つの案を比べました。

| 案 | age の書き方 | bio の書き方 | 判断 |
| --- | --- | --- | --- |
| 値から制約をつなぐ | `integer().min(0).max(150).optional()` | `text().max(500).nullable()` | 採用。型を選んだ後、使える制約が補完に出る |
| オプションオブジェクト | `integer({ minimum: 0, maximum: 150, optional: true })` | `text({ maxLength: 500, nullable: true })` | JSON に近く一覧性が高い。上限名やキーの省略可否を各型のオプションに持つ負担がある |
| 外側の関数で包む | `optional(integer({ min: 0, max: 150 }))` | `nullable(text({ max: 500 }))` | 外側から省略可否が読める。両方を許す場合や配列で括弧と import が増える |

`.min()` などは制約を重ねるたびに新しい宣言を返します。`.nullable()` で値の型を広げ、最後の `.optional()` でオブジェクトのキーを省略可にします。必須キーを列挙する別のリストは不要です。`array(text().optional())` のように配列内に「欠落」を持ち込む書き方は型検査で止まります。

## アプリのコードで値を作る

`Profile.create({ name: 'Ada', bio: null })` は型推論された入力を取り、`Profile.parse(raw)` は外部から来た未知の値を取ります。検証処理は1つです。`parse` に型付きと `unknown` の両方の呼び出し方を重ねると、誤った入力も後者に一致します。手元で書くリテラルに型エラーを出すために入口を分けました。`Form.create` は編集中の状態を作るので、未完成の入力でも開始できます。

[エディターのテスト](../tests/editor.test.ts) では `name` を入力した後に `age?` と `bio`、通貨に `usd`、`eur`、`jpy`、施設の種類に `studio` を選んだ後に `room` と `floor?` が補完されることを TypeScript の言語サービスで確認します。[型検査](../tests/workshop-types.ts) は判別タグに合わない項目や別の ID 型も、モデルを書いた位置で拒否します。

## 参考にした設計と判断

| 参考 | 採り入れた点 | Mofu での課題と選択 |
| --- | --- | --- |
| [Zod の宣言](https://zod.dev/api) と [parse / safeParse](https://zod.dev/basics) | 制約の連鎖、例外と分岐の両方で使える検証 | 暗黙の変換や任意の関数を4言語で共有するのは難しい。JSON の値を厳密に検証し、未知キーを拒否。`optional()` は Zod の `exactOptional()` 相当の省略規則に固定 |
| [Valibot の partialCheck](https://valibot.dev/api/partialCheck/)、[forward](https://valibot.dev/api/forward/)、[翻訳](https://valibot.dev/guides/internationalization/) | 関係する値が揃った時点で比較し、直すべき箇所に違反を付ける | 宣言に参加する関数や import が増える。`compare` に左右のキーと演算子をまとめ、翻訳はコードとパラメーターで渡す |
| [ArkType の式](https://arktype.io/docs/expressions) と [オブジェクト](https://arktype.io/docs/objects) | 型と範囲を短く書ける。タグで選択肢を絞れる | 文字列式に独自の文法が必要になる。短い式での絵文字の長さの違いを [実測](measurements.md) し、単位を全言語で固定。判別キーは `variant` に一度だけ書く |
| [Effect Schema](https://effect.website/docs/v4/schema/advanced-usage) と [ブランド型](https://effect.website/docs/v4/code-style/branded-types) | 入力と検証後の値を区別し、用途ごとの ID を表現する | 任意の変換や副作用まで多言語化すると実装差が増える。移植する変換を組み込みの型・入力表現・既定値に絞り、ローカルの双方向変換を分離 |
| [TypeBox](https://github.com/sinclairzx81/typebox) | 値の宣言と静的型の対応、検査可能なデータ表現 | JSON Schema の `required` と `default` だけではデコード時の補完やエラー順を指定できない。入力時の省略と値の制約を IR で分離 |
| [Standard Schema](https://standardschema.dev/schema) と [Standard JSON Schema](https://standardschema.dev/json-schema) | `~standard` で型、検証結果、JSON Schema 変換を公開 | 検証 API から任意のライブラリの処理を復元することはできない。外部向けの互換性はフォームで試し、ネイティブ生成は宣言由来の IR に限定 |
| [TypeSpec の emitter](https://typespec.io/docs/extending-typespec/emitters-basics/) | 共通モデルと出力先固有の処理を分ける | 新しい記述言語やプラグイン配布の負担を抑えたい。TypeScript の宣言を使い、生成器は内部の小さな関数として登録 |
| [Protovalidate の適合テスト](https://github.com/bufbuild/protovalidate/blob/main/docs/conformance.md) | 共通の期待値を独立した実行器で照合 | 一つの実装を正解にすると共通の誤りが残る。手で定めた JSON ケースを各言語に渡し、言語固有の文言からパス、コード、制約値を分離 |
| [Protobuf のフィールドの存在](https://protobuf.dev/programming-guides/field_presence/) と [JSON Schema の参照](https://json-schema.org/understanding-json-schema/structuring) | 既定値と省略の区別、名前付き型の参照 | 部分更新で「変更なし」と「消す」を区別するには3状態が要る。通常の省略は各言語の Optional にして、両方を許す場合だけ `MofuField` を使う |
| [Drizzle の型推論](https://orm.drizzle.team/docs/goodies) | 一宣言から利用段階ごとの型を得る | 既定値があると入力と出力の必須項目が異なる。`Input<typeof S>` と `Infer<typeof S>` に分け、更新は `S.partial()` で実行時の規則ごと変更 |
| [Prisma の生成フロー](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/generating-prisma-client) | 宣言を変更して一つの CLI で生成 | 生成漏れのリスクがある。TS は生成前から使え、ネイティブ成果物は `generate --check` で実ファイルと比較 |

## 入力画面から決めた API

[編集画面](editors.md) で試したのは、定員を選んで消し、`-` まで書いてから `0032` に直す操作です。検証に失敗している間も、カーソル位置とユーザーが書いた文字は維持したい。ここからモデルとフォームの責務を分けました。

| 設計案 | 編集時 | 保存時 | 判断 |
| --- | --- | --- | --- |
| すべてのコンストラクターと setter で検証 | 失敗した値を別の場所に保持する必要がある | 初期生成時の保証が強い | 不変の ID で採用。一般の入力項目では途中の文字列が失われやすい |
| すべてのモデルに専用の入力状態型を生成 | すべての欄をラップしてバインドする | 型で状態を区別しやすい | 表示専用モデルにも型と変換が増える。各 UI の状態管理と役割が重なる |
| 型付きモデルに項目別の検証器を生成し、編集用の入力を使うときだけ明示 | 通常の値を編集。フォームで入力途中の文字を保持 | `validated()` で検証し、フォームならモデルへ変換 | 採用。保存直前の再検査を呼び出し側に求めることが代償 |

- **TypeScript** では `Input<typeof EventForm>` と `Infer<typeof EventForm>` が違います。`form(Event)` で曖昧さのない項目を自動選択し、`form(Event, 'capacity')` では対象欄を補完から選べます。フィールドに結び付いたエラーは `fields.capacity.issuesIn(issues)` で拾います。
- **Swift** は書き換え可能な値型と型付きの `throws` を使います。`@State` と `Binding` は画面の所有物です。日付の入力方法を UI 側で選べます。
- **Kotlin** は `data class`、`copy`、`Result` とタグ分岐の `sealed interface` を使います。IME を管理する `TextFieldState` を生成モデルに入れる必要がありません。
- **Rust** では編集と保存を借用と所有権で区別します。`.validate()` は借用、`.validated()` は値を受け取って返します。専用 ID は [TryFrom](https://doc.rust-lang.org/std/convert/trait.TryFrom.html) と `FromStr` を実装します。

## 検証規則をどこに置くか

厳密な入力、既定値、形式、長さ、範囲、タグ、比較はポータブルな宣言です。アプリ固有の会場定員や予約可能日などは、モデルが妥当なときだけ呼ぶ追加関数にできます。4言語で使う条件をホスト固有の関数で書いても自動的には移植できません。`refine` の戻り値を生成対象にすると失敗します。

[Protovalidate のカスタム規則](https://protovalidate.com/schemas/custom-rules/) のように共通式を使う方法もあります。式言語を導入すると式の型検査と実行環境を各ターゲットで維持する必要があります。まず日付、時刻、値の大小、確認欄の一致という頻出条件を6演算子で扱い、`.compare('endsOn', '>=', 'startsOn')` で終了日にエラーを出せるようにしました。

[計測](measurements.md) は宣言の短さ、エラーの差、型検査、実行時サイズを個別に比較します。最短の宣言を選ぶだけでは、長さの単位、未知キー、明示的な `undefined` の扱いの差が見えません。

## 生成の境界

1. [スキーマ](../packages/schema/src/schema.ts) が不変の値規則を作り、[TypeScript の検証器](../packages/schema/src/validate.ts) がその規則を読みます。コアは Node.js、CLI、DB、ネットワーク、UI をインポートしません。
2. [IR の変換と検査](../packages/schema/src/ir.ts) が名前付き export にモデル名を付けます。`parseIR` にデコード済み JSON を渡す経路もあります。キー順を正規化してから、未対応の契約を検出します。
3. [共通の型変換](../packages/cli/src/emit/model.ts) で入れ子に名前を付け、省略と null の組み合わせを各言語に渡します。[出力先の一覧](../packages/cli/src/emit/index.ts) と言語ごとの生成関数を分けています。生成物に書くのはフィールドの一覧と規則だけです。検査、エラー、JSON の読み書き、編集状態は[言語ごとのライブラリ](../native/README.md)が受け持ちます。他言語の VM やサービスは必要としません。
4. [ファイルの比較と更新](../packages/cli/src/output.ts) は宣言や言語の意味に依存しません。[CLI テスト](../tests/cli.test.ts) でインストール直後、2回目の生成、手で古くした場合、ターゲットを外した場合を確認します。

共通部分を生成ファイルに同梱する案も試しました。依存は増えず、1ファイルで完結します。一方で、2つの出力を同じ Swift モジュールに入れると `MofuIssue` などの名前が衝突し、Kotlin と Rust では出力ごとに別の型になります。モデルを1つ足すたびに、レビューする差分にも共通部分の変更が混ざります。ライブラリに分けた場合の代償は、アプリの依存が1つ増えることと、CLI と版を揃える必要があることです。生成ファイルの2行目に必要な版を書き、Rust のマニフェストはその版だけを受け付けます。

IR の `version` は文書形式と検証規則の識別子です。生成ファイルの差は実バイトで検出するので、生成器の更新だけで内容が変わった場合も検出できます。将来の ORM や Sync はこの IR を参照し、保存先・更新権限・競合解決などの追加情報をそれぞれの層に持つ想定です。現時点では Schema と任意の Forms が利用できます。SQL と Protobuf への投影は [独立した実験](../experiments/interop/README.md) に閉じています。

## 何を型に持たせるか

[精度と同値の仕様](types.md)の出発点は、同じ `price` がフォームでは `"12."`、計算では整数係数、保存では `"12.00"` になり得ることです。これらを区別すると、入力途中で値が消えたり、JSON 化の前に丸められたりする箇所が分かります。

| 選択肢・参考 | 効く場面 | 採用した境界 |
| --- | --- | --- |
| [Zod Codecs](https://zod.dev/codecs) と [Effect Schema の変換](https://effect.website/docs/v4/schema/transformations/) | アプリの値と外部表現を双方向に対応付ける | `json(S)` と `codec(S, …)` を分ける。アプリ独自の変換は往復を実際の入力ごとに確認する。純粋関数と妥当な等価判定が必要で、二度の変換コストを払うのは明示した境界だけ |
| [Valibot の変換](https://valibot.dev/api/transform/) と [trim](https://valibot.dev/api/trim/) | 受理前の下処理を順に記述する | 文字列の検査は返す値を変更しない。空白除去や ASCII 変換は `normalizeText` にまとめ、ID と固定精度の正規化は対象型の仕様として記述 |
| [SuperJSON](https://github.com/flightcontrolhq/superjson) と [Seroval](https://github.com/lxsmnsyc/seroval) | JavaScript 同士で組み込み型やオブジェクトの構造を復元する | 共有する型が既知ならスキーマから復元できる。`wire.encode(value)` を既存の転送ライブラリに渡し、逆側で `wire.decode` を使える。独自メタデータや共有参照の表現を他言語に要求しない |
| [TypeSpec の scalar](https://typespec.io/docs/language-basics/scalars/) と [JSON Schema の numeric](https://json-schema.org/understanding-json-schema/reference/numeric) | 論理的な範囲と出力先の表現を区別する | `integer` と `int64` が Swift で同じ `Int64` になっても、IR の範囲、JSON の型、フォームの文法は独立に決まる。普通の `integer` は型推論を軽く保ち、値ごとの数値リテラル型を生成しない |
| [Drizzle の SQLite 型](https://orm.drizzle.team/docs/column-types/sqlite) と [Prisma の特殊型](https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types) | DB からアプリ型へ変換し、計算や絞り込みに使う | 保存形式を選んだだけでは順序や文字列化の保証は決まらない。金額の負数と大きい整数について行の復元、並び順、再送信をそれぞれ実測 |
| [Swift Codable](https://developer.apple.com/documentation/foundation/encoding-and-decoding-custom-types)、[Kotlin の serializer](https://github.com/Kotlin/kotlinx.serialization/blob/master/docs/serializers.md)、[Serde](https://serde.rs/field-attrs.html) | ネイティブの標準的な呼び出し方で手元の制約を適用する | 自動生成される Optional だけに頼ると欠損と null の両方を許す型で状態が潰れる。該当する欄だけ存在を表す型を生成し、読み書きと直接検証で同じ規則を使う |
| [Protobuf の存在](https://protobuf.dev/programming-guides/field_presence/) と [Protovalidate](https://protovalidate.com/schemas/standard-rules/) | 型付き転送と再利用できる制約 | `optional` と `oneof` を使ってゼロ、false、空文字、明示 null を区別する。Mofu の型が先にあるので、転送用の制約宣言を第2の原本にしない |

`json(S)` が [Standard JSON Schema](https://standardschema.dev/json-schema) を実装します。`S` をそのまま JSON の型として公開すると、`bigint` や `Uint8Array` を受け取るという型情報と実際に送信する文字列が一致しません。`S`、`json(S).decoder`、`form(S)` は [Standard Schema](https://standardschema.dev/schema) として入力の異なる同一出力の検証器です。型の整合は [型検査](../tests/value-types.ts) で確認します。

## 保存前後で変わる検証

同じ宣言に対して、入力時と読み戻し時では「値がない」意味が変わります。[購入記録の往復実験](../experiments/interop/README.md#存在と版を保持する) では通貨を落とすと、通常の新規作成は既定の通貨で成功します。そこで `Receipt.output` を用意し、保存済みの値では通貨を必須とする規則を元の宣言から導きます。`json(Receipt.output)` は同じ規則を転送値に適用します。保存先が追加されても通貨や既定値付きの項目を個別に列挙する必要はありません。

部分更新には [`diff` と `applyTo`](types.md#編集したモデルから部分更新を作る) を使います。一方で差分を作り、もう一方で保存済みの値に反映し、編集結果と同値になることを試験します。画面上の文字列が変わっただけなら、レコードを書き換えずに済みます。更新の対象外である ID の変更と、既存キーを省く操作は表現できないため、該当するパスを示して失敗します。キーの削除を `null` に変えるような判断はアプリ側に残します。

## Forms を別パッケージにした理由

旧 `Event.form('capacity')` は発見しやすい一方で、フォームを使わない人にも画面固有のメソッドが見えます。文字列の読み取り自体は CLI 引数でも有用です。そこで Schema の独立した入口に `textInput` を置き、[Forms](forms.md) がそれを使って入力の選択、編集、確定、取り消しを加えます。Forms を読み込まなくても同じモデルが使えます。将来の ORM や Sync も必要な層から宣言を参照できます。

[React と TanStack Form](https://tanstack.com/form/latest/docs/framework/react/guides/validation) では既存の状態管理に検証器だけを渡せます。直接使う場合は `editor.set` が次の状態を返すため、操作前の値を非同期の応答と照合できます。[SwiftUI Binding](https://developer.apple.com/documentation/swiftui/binding) には書き換えられる下書き、[Compose](https://developer.android.com/develop/ui/compose/text/user-input) にはキーボード側で保持する状態から作れるスナップショットが合いました。Rust では失敗後に入力を保つ `editor.commit()` と、所有権を渡してコピーを避ける `draft.validated()` のどちらも使えます。

## 書式を追加する基準

[Zod](https://zod.dev/api) の直接呼べる書式、[Valibot](https://valibot.dev/api/startsWith/) の関心ごとに分けた検査を参考にしました。先頭、末尾、部分文字列はリテラルで4言語の動作を指定でき、IR とエラーにも値を残せます。書式は `email().endsWith('@example.org')` のように制約と組み合わせられます。

[絵文字](text.md) は1個だけを求める用途に合わせて別の型としました。[Valibot の emoji](https://valibot.dev/api/emoji/) などが受け入れる範囲との違いは [公式データで比較](measurements.md) しています。判定表を使わないアプリに同梱しないことも、追加の条件です。

- 採用した IPv4、ASCII hostname、slug、ULID、Base64 は文法を固定しました。Base64 を検査したい場合とバイト列を得たい場合では、長さと順序の単位が異なるので型を分けました。
- 任意の正規表現は各エンジンの文法・挙動・実行コストが異なります。アプリ固有なら `refine` で明示します。全言語への埋め込みは行いません。
- 地域依存の大文字小文字変換、国際化ドメインの変換、CUID 各世代、IPv6 のゾーンや省略表記には、入力の許容範囲と同値性の選択が必要です。よく使う条件をすでに短く書ける場合は、似た名前のメソッドを追加せず、ホスト言語での拡張を残します。

## 規則と生成先の追加

新しい共有制約は、実際の宣言、正常値、境界値、不正値、エラーのパスとコードを先に決めます。次に [規則](../packages/schema/src/rules.ts)、[検証器](../packages/schema/src/validate.ts)、[IR 読み取り](../packages/schema/src/ir.ts)、[JSON Schema 投影](../packages/schema/src/json-schema.ts)、[メッセージ](../packages/schema/src/messages.ts) を更新します。各ネイティブ言語の[ライブラリ](../native/README.md)は直接検証とデコードで同じ検査関数を使います。表示文と絵文字表は `npm run generate:native` で TypeScript 側から写します。既存文書の意味が変わるときは IR のバージョンを上げ、古い生成器が未知の条件を無視してしまうことを防ぎます。

新しい生成先は [共通のモデル](../packages/cli/src/emit/model.ts) を受け取る変換関数、検査や JSON の読み書きを持つ [ライブラリ](../native/README.md)、[対象名](../packages/cli/src/config.ts)、[出力の登録](../packages/cli/src/emit/index.ts)、[出力ファイルの管理](../packages/cli/src/output.ts) と実行テストを追加します。現時点で外部プラグイン API は固定していません。
