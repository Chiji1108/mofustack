# 入力チェックと文字列変換

[ホーム](../README.md) · [リアクションのサンプル](../examples/reactions/main.ts) · [書式一覧](contract.md#書式) · [サイズの計測](measurements.md)

## リアクション1個を受け取る

```ts
import assert from 'node:assert/strict'
import { emoji, emojiVersion, object, sameValue } from '@mofustack/schema'

const Reaction = object({ icon: emoji() })
for (const icon of ['🐾', '🇯🇵', '👍🏻', '👨‍👩‍👧‍👦', '1️⃣', '❤️']) {
  assert.equal(Reaction.parse({ icon }).icon, icon)
}
for (const icon of ['🐾🐾', '猫', '1', '❤', '🏻', '🦰', ' 🐾']) {
  const [issue] = Reaction.fields.icon.validate(icon)
  assert.equal(issue?.code, 'format.emoji')
  assert.deepEqual(issue?.path, ['icon'])
}

const imported = emoji({ allowUnqualified: true })
assert.equal(imported.parse('❤'), '❤')
assert.equal(imported.safeParse('🏻').success, false)
assert.equal(sameValue(imported, '❤', '❤️'), false)
assert.equal(emojiVersion, '18.0')
```

[Unicode Emoji 18.0 の公式データ](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt) にある **1行のスカラー列との完全一致** を検査します。[UTS #51](https://unicode.org/reports/tr51/tr51-31.html) の分類を使います。OS のフォント、正規表現の Emoji プロパティ、書記素の分割処理には依存しません。検証に成功しても古い端末では表示できない場合があります。

| 公式の区分 | 件数 | `emoji()` | `allowUnqualified: true` |
| --- | ---: | --- | --- |
| fully-qualified | 3,963 | ○ | ○ |
| minimally-qualified | 1,029 | × | ○ |
| unqualified | 243 | × | ○ |
| component | 9 | × | × |
| リスト外、複数個、未完成の ZWJ 列 | — | × | × |

`❤️` は U+2764 U+FE0F、`❤` は U+2764 です。絵文字表示を指定した前者を既定で受け入れます。古いアバターの読み込みなど、表記の揺れを許す場面で後者も選べます。異体字セレクターの自動補完や削除は行いません。肌の色や髪の部品だけの入力、地域指示記号が1文字だけの入力はどちらでも拒否します。

`text().length(1)` はスカラー1個です。国旗は2個、家族の ZWJ 列は複数個なので、アバターには `emoji()` を直接使います。配列なら `array(emoji()).max(5)` と書けます。フィールド、既定値、配列、nullable、Forms、ネイティブの直接検証で同じ規則を使います。

## 同じ入力で4言語を試す

```sh
npm run demo:reactions
npm run demo:reactions:native -- '🐾🐾' '🇯🇵' '❤' '👨‍👩‍👧‍👦' '🏻'
```

2つ目のコマンドは [TypeScript](../examples/reactions/edit.ts)、[Swift](../examples/reactions/native/main.swift)、[Kotlin](../examples/reactions/native/Main.kt)、[Rust](../examples/reactions/native/main.rs) で同じ編集を実行して出力を照合します。Swift 6、JDK、Gradle、Rust が必要です。この例の生成ファイルに JSON の読み書きは含みません。生成先は `.build/conformance/reactions` です。

入力はコマンドライン引数1個につき1回の保存操作です。最初の値は `🐾` です。上の例では `🐾🐾` が `format.emoji` になり、最後の `🏻` が拒否されても直前に保存できた家族の絵文字が残ります。`Avatar` に読み込んだ `❤` と、明示的に変換した `print-club` も照合します。引数なしなら共通の確認例を実行します。

## 条件を重ねる

```ts
import {
  base64, bytes, hostname, ipv4, json, normalizeText, slug, text, ulid,
} from '@mofustack/schema'

const Handle = text().trimmed().startsWith('@').min(2)
const Site = hostname().endsWith('.org')
const Label = text().includes('🐾')
assert.equal(Handle.parse('@PrintClub'), '@PrintClub')
assert.equal(Handle.validate(' @PrintClub')[0]?.code, 'text.trimmed')
assert.equal(Site.parse('Print.example.org'), 'Print.example.org')
assert.equal(Site.validate('print.net')[0]?.expected, '.org')
assert.equal(Label.parse('Print 🐾'), 'Print 🐾')
assert(!ipv4().safeParse('192.168.0.01').success)
assert.equal(ulid().parse('01arz3ndektsv4rrffq69g5fav'), '01arz3ndektsv4rrffq69g5fav')

const raw = '　Print-Club '
assert(!slug().safeParse(raw).success)
assert.equal(slug().parse(normalizeText(raw, 'trim', 'asciiLower')), 'print-club')
assert.equal(normalizeText('café', 'asciiUpper'), 'CAFé')

assert.equal(base64().parse('AQ=='), 'AQ==')
assert(!base64().safeParse('AR==').success)
assert.deepEqual(json(bytes().length(1)).decode('AQ=='), Uint8Array.of(1))
```

`startsWith`、`endsWith`、`includes` は空でない文字列を指定します。大文字小文字、結合文字、改行、NUL を区別します。`trimmed()` は両端の空白を拒否し、空文字列を許します。空も拒否するときは `.nonempty()` を加えます。書式、文字数、追加条件を指定した場合、長さ、書式、追加条件の宣言順で最初の違反を返します。接頭辞などの違反には `expected` が入ります。

| 宣言 | 値の条件 | 比較 |
| --- | --- | --- |
| `slug()` | 半角英小文字・数字を単一の `-` で区切る。先頭と末尾の区切りは不可 | 完全一致 |
| `hostname()` | ASCII 英数字とハイフンの1〜63文字のラベル、全体253文字以内。英字を含み、先頭末尾のハイフンと末尾のドットは不可。単一ラベル可 | ASCII の大小を無視 |
| `ipv4()` | 0〜255の十進数を4個、ドットで区切る。複数桁の先頭ゼロ不可 | 表記どおり。整列は文字列順 |
| `ulid()` | [ULID](https://github.com/ulid/spec) の26文字、先頭0〜7、I・L・O・U なし。生成時刻や一意性は検査しない | ASCII の大小を無視 |
| `base64()` | [RFC 4648](https://www.rfc-editor.org/rfc/rfc4648.html#section-4) の標準 Base64、必要なパディング、ゼロの未使用ビット。空文字可。改行と URL 用の文字は不可 | 文字列のまま。バイト列にするなら `json(bytes())` |

検査だけなら元の文字列を保持します。型付き ID にすると `uuid().brand('UserId')` とホスト名は小文字、`ulid().brand('PostId')` は大文字になります。ブランドに接頭辞などを組み合わせるときは出力時の表記に合わせます。入力のリテラル検査自体は常に大小を区別します。

## 書き換えは明示する

`normalizeText` は指定順に処理します。`trim` は [Unicode 18.0 White_Space](https://www.unicode.org/Public/18.0.0/ucd/PropList.txt) を両端から外します。U+0085 や全角空白を含み、U+200B、U+FEFF は含みません。`asciiLower` と `asciiUpper` は A〜Z、a〜z だけを変換します。ロケールを伴う表示用の大文字化や Unicode 正規化はアプリで指定します。

| 言語 | 同じ下処理 |
| --- | --- |
| TypeScript | `normalizeText(raw, 'trim', 'asciiLower')` |
| Swift | `MofuText.normalize(raw, .trim, .asciiLower)` |
| Kotlin | `MofuText.normalize(raw, MofuText.TRIM, MofuText.ASCII_LOWER)` |
| Rust | `MofuText::normalize(raw, &[MofuText::Trim, MofuText::AsciiLower])` |

ネイティブの `MofuText` は各言語のライブラリに入っています。フォームへ入力するたびに書き換えるとカーソルや入力中の文字列に影響するため、取り込み時や確定操作に合わせて使います。

## Unicode データの保守

`npm run demo:reactions` で確認できます。[生成器](../scripts/emoji.mjs)は同じ接尾部を共有する非循環の状態機械を作り、連続した遷移を範囲で格納します。18.0 の照合表は269状態、1,163区間、6,355バイトです。生成時と `npm run check` では、圧縮後の全経路を展開して元のコードポイント列と照合します。余計な遷移、欠けた遷移、区間の重複、終端の分類違いを検出します。2つのモードで表を共有します。

- TypeScript は名前付き import と未使用コードを除くバンドラーを使います。検証用テーブルは最初の使用時に展開します。ESM を直接読む処理系、パッケージの配布ファイルや IR を読む開発ツールにはデータモジュールも含まれます。
- ネイティブの表は[言語ごとのライブラリ](../native/README.md)に1つずつ入り、生成ファイルには含みません。Rust は使わない表を実行ファイルから除きます。Swift では表がアプリに残ります。Kotlin では R8 が使わないクラスを除けます。IR と JSON Schema にはバージョンと許容モードを記録します。バージョン違いの IR は診断します。
- `npm run measure:features` で未使用、使用、両モードのサイズと表の重複を確認できます。[照合テスト](../tests/unicode/cases.ts)は公式ファイルを直接読み、印字列とコードポイントが一致することから確認します。全5,244行を両モードで試し、追加の失敗・既定値を含めて10,540件です。

更新はレビュー可能な変更として扱います。

1. Unicode 公式の版付き URL から `emoji-test.txt` を取得し、[固定ファイル](../tests/unicode/emoji-test.txt) を置き換えます。[利用条件](https://www.unicode.org/license.txt) を確認します。
2. `shasum -a 256 tests/unicode/emoji-test.txt`、ヘッダーの版と各区分の件数を確認し、[source.json](../tests/unicode/source.json) の URL、版、ハッシュ、件数を更新します。以前の受理集合との増減と、追加テストで拒否していた列が公式採用されたかを確認します。
3. `npm run generate:emoji`、`npm run generate` を実行します。前者は TypeScript と3つのライブラリの表をまとめて更新します。状態数や区間数がビット幅を超えたら、生成器と4言語のデコーダーを同時に更新します。
4. 明示した版の期待値とドキュメントを更新し、`npm run verify`、`npm run test:features`、`npm run measure:features` を実行します。新しい絵文字を保存する前に読み手の対応版を確認します。
