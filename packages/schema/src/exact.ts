import type { BuiltinCode } from './messages.js'
import { DefinitionError, type EmojiRule, type ExactRule } from './rules.js'

type Failure = { code: BuiltinCode; limit?: number | string }
export type ExactValue = bigint | string | Uint8Array
type Read = (input: unknown, json: boolean) => Failure | { value: ExactValue }

// Builders attach only the conversions they use. A symbol survives nullable() and linked package
// copies. The IR reader copies string keys alone and never trusts or serializes the implementation.
const readKey = Symbol.for('@mofustack/schema/3/read')

export function implementation<R extends ExactRule | EmojiRule>(rule: R, read: Read): R {
  return { ...rule, [readKey]: read }
}

export function readExact(rule: (ExactRule | EmojiRule) & { [readKey]?: Read }, input: unknown, json: boolean) {
  const read = rule[readKey]
  if (!read) throw new DefinitionError('Use the original declaration to validate typed values.')
  return read(input, json)
}
