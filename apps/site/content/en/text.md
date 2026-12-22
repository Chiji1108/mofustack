# Text and emoji

Validate a single reaction or a strict text format. Apply changes to the original spelling only when you request them.

## Accept one emoji [#emoji]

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

`emoji()` accepts a fully qualified sequence from [Unicode Emoji 18.0](https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt). The same table runs on all four platforms. A device can still lack a glyph for an accepted sequence.

| Input | Default | `allowUnqualified` |
| --- | --- | --- |
| 🐾 🇯🇵 👍🏻 👨‍👩‍👧‍👦 1️⃣ ❤️ (one at a time) | Pass | Pass |
| ❤ | Fail | Pass |
| 🏻 or 🦰 alone | Fail | Fail |
| 🐾🐾 or ordinary text | Fail | Fail |

The relaxed mode adds listed minimally qualified and unqualified spellings. It keeps their code points. [Try a reaction](/playground?example=reaction&view=validate).

## Check text without changing it [#text]

```ts
import { text, normalizeText } from '@mofustack/schema'

const Handle = text().trimmed().startsWith('@').min(2)
const raw = ' @Mofu '
console.log(Handle.safeParse(raw).success) // false
const clean = normalizeText(raw, 'trim', 'asciiLower')
console.log(Handle.parse(clean)) // @mofu
```

`length`, `min`, and `max` count Unicode scalars. A flag contains two. `startsWith`, `endsWith`, and `includes` are case-sensitive. `trimmed` checks the ends for Unicode whitespace. `normalizeText` runs the steps you supply in order. Case conversion covers ASCII letters.

## Select a format [#formats]

Use `email()` for the portable mailbox rules, `url()` for HTTP or HTTPS, `hostname()` for an ASCII host name, and `ipv4()` for four decimal octets. `slug()` accepts lowercase ASCII letters and digits in hyphen-separated groups. `base64()` checks a string. `bytes()` gives you binary data after decoding JSON.
