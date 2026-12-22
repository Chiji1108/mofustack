# 文字列と絵文字

リアクション1個や文字列の書式を検証し、表記を変更する処理は必要なときに指定します。

## 絵文字1個を受け取る [#emoji]

```ts
import { emoji, emojiVersion, sameValue } from '@mofustack/schema'

const Reaction = emoji()
const Imported = emoji({ allowUnqualified: true })
console.log(emojiVersion) // 18.0
console.log(Reaction.safeParse('👨‍👩‍👧‍👦').success) // true
console.log(Reaction.safeParse('🐾🐾').success) // false
console.log(Imported.parse('❤')) // ❤
console.log(sameValue(Imported, '❤️', '❤')) // false
```

`emoji()` は [Unicode Emoji 18.0](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt) の fully-qualified に分類された列と完全一致するときに通ります。4言語とも同じ表を使います。端末のフォントによっては合格した絵文字が表示できない場合もあります。

| 入力 | 既定 | `allowUnqualified` |
| --- | --- | --- |
| 🐾 🇯🇵 👍🏻 👨‍👩‍👧‍👦 1️⃣ ❤️ を1個ずつ | 合格 | 合格 |
| ❤ | エラー | 合格 |
| 🏻 または 🦰 のみ | エラー | エラー |
| 🐾🐾 または通常の文字列 | エラー | エラー |

緩和モードでは minimally-qualified と unqualified の列も受け入れ、入力したコードポイント列を保ちます。[リアクションを試す](/playground?example=reaction&view=validate)。

## 文字列を変更せずに検査する [#text]

```ts
import { text, normalizeText } from '@mofustack/schema'

const Handle = text().trimmed().startsWith('@').min(2)
const raw = ' @Mofu '
console.log(Handle.safeParse(raw).success) // false
const clean = normalizeText(raw, 'trim', 'asciiLower')
console.log(Handle.parse(clean)) // @mofu
```

`length`・`min`・`max` は Unicode スカラー数を数えます。国旗は2個です。`startsWith`・`endsWith`・`includes` は大小を区別します。`trimmed` は両端の Unicode 空白を検査します。`normalizeText` は指定した順に処理します。大小変換の対象は ASCII 英字です。

## 書式を選ぶ [#formats]

`email()` は共通仕様のメールアドレス、`url()` は HTTP または HTTPS、`hostname()` は ASCII のホスト名、`ipv4()` は十進表記の4オクテットを検査します。`slug()` は ASCII 小文字と数字のグループをハイフンで結んだ表記です。`base64()` は文字列を検査します。JSON からバイナリを復元するときは `bytes()` を使います。
