import { decodeBase64 } from './base64.js'
import { emojiData, emojiRoot, emojiVersion } from './emoji-data.js'
import { implementation } from './exact.js'
import { DefinitionError, type EmojiRule } from './rules.js'
import { ScalarSchema } from './schema.js'

// The official table is optional and decoded only on first use. See scripts/emoji.mjs for its layout.
let bytes: Uint8Array | undefined
function qualification(text: string) {
  const table = bytes ??= decodeBase64(emojiData)!
  const word = (at: number) => table[at]! * 256 + table[at + 1]!
  const header = (emojiRoot + 2) * 2
  let state = emojiRoot
  for (let i = 0; i < text.length;) {
    const scalar = text.codePointAt(i)!
    i += scalar > 0xffff ? 2 : 1
    let lo = word(2 * state) >> 2, hi = word(2 * state + 2) >> 2
    state = -1
    while (lo < hi) {
      const mid = (lo + hi) >> 1, pos = header + 5 * mid
      const first = word(pos) * 256 + table[pos + 2]!, edge = word(pos + 3)
      if (scalar < first) hi = mid
      else if (scalar > first + (edge >> 9)) lo = mid + 1
      else { state = edge & 511; break }
    }
    if (state < 0) return 0
  }
  return word(2 * state) & 3
}

export function emojiImplementation<R extends EmojiRule>(rule: R): R {
  return implementation(rule, value => {
    if (typeof value !== 'string') return { code: 'type.text' }
    if (/[\ud800-\udfff]/u.test(value)) return { code: 'text.unicode' }
    const status = qualification(value)
    return status === 1 || (status === 2 && rule.allowUnqualified) ? { value } : { code: 'format.emoji' }
  })
}

export interface EmojiOptions {
  /** Accept listed minimally-qualified and unqualified spellings too. The input is preserved. */
  readonly allowUnqualified?: boolean
}

/** One fully-qualified Unicode emoji. Rejects isolated components and adjacent reactions. */
export function emoji(options: EmojiOptions = {}) {
  if (arguments.length > 1 || !options || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(k => k !== 'allowUnqualified') ||
      (options.allowUnqualified !== undefined && typeof options.allowUnqualified !== 'boolean')) {
    throw new DefinitionError('Use emoji() or emoji({ allowUnqualified: true }).')
  }
  return new ScalarSchema<string, EmojiRule>(emojiImplementation({
    kind: 'emoji', version: emojiVersion, allowUnqualified: options.allowUnqualified ?? false,
  }))
}
