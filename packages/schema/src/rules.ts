/** Literals that can be embedded directly in IR. Wide integers use their wire spelling. */
export type Scalar = string | number | boolean | null
export type ImmutableValue = Scalar | bigint

export function defaultLiteral(value: ImmutableValue): Scalar {
  return typeof value === 'bigint' ? String(value) : value
}

export type Field = {
  readonly name: string
  readonly value: Rule
} & (
  | { readonly optional: false; readonly default?: never }
  | { readonly optional: true; readonly default?: Scalar }
)

export const formats = ['email', 'url', 'uuid', 'date', 'time', 'dateTime', 'ipv4', 'hostname', 'slug', 'ulid', 'base64'] as const
export type Format = typeof formats[number]

export const operators = ['<', '<=', '>', '>=', '==', '!='] as const
export type Operator = typeof operators[number]
export interface Comparison {
  readonly field: string
  readonly op: Operator
  readonly other: string
}

export interface ObjectRule {
  readonly kind: 'object'
  readonly fields: readonly Field[]
  readonly checks?: readonly Comparison[]
}

export interface Reference {
  readonly kind: 'ref'
  readonly name: string
}

export interface VariantRule {
  readonly kind: 'variant'
  readonly tag: string
  readonly cases: readonly { readonly name: string; readonly value: ObjectRule | Reference }[]
}

export type TextTest = { readonly op: 'trimmed' } |
  { readonly op: 'startsWith' | 'endsWith' | 'includes'; readonly value: string }

export interface TextRule {
  readonly tests?: readonly TextTest[]
  readonly kind: 'text'
  readonly minLength?: number
  readonly maxLength?: number
  readonly format?: Format
  readonly brand?: string
}

export interface IntegerRule {
  readonly kind: 'integer'
  readonly minimum?: number
  readonly maximum?: number
}

export interface NumberRule {
  readonly kind: 'number'
  readonly minimum?: number
  readonly maximum?: number
}

export interface ArrayRule {
  readonly kind: 'array'
  readonly items: Rule
  readonly minItems?: number
  readonly maxItems?: number
}

export interface EnumRule {
  readonly kind: 'enum'
  readonly values: readonly [string, ...string[]]
}

/** JSON-safe declarations. Integer bounds in this family never pass through binary64. */
export type WideKind = 'int64' | 'uint64' | 'bigInteger'
export interface WideRule<K extends WideKind = WideKind> {
  readonly kind: K
  readonly minimum?: string
  readonly maximum?: string
}
export interface DecimalRule {
  readonly kind: 'decimal'
  readonly precision: number
  readonly scale: number
  readonly minimum?: string
  readonly maximum?: string
}
export interface BytesRule {
  readonly kind: 'bytes'
  readonly minLength?: number
  readonly maxLength?: number
}
export interface InstantRule {
  readonly kind: 'instant'
}
export type ExactRule = WideRule | DecimalRule | BytesRule | InstantRule

export interface EmojiRule {
  readonly kind: 'emoji'
  readonly version: typeof import('./emoji-data.js').emojiVersion
  readonly allowUnqualified: boolean
}

export type ScalarRule = (TextRule | EmojiRule | IntegerRule | NumberRule | EnumRule | { readonly kind: 'boolean' }
  | WideRule | DecimalRule | InstantRule)
  & { readonly nullable?: true }

export type Rule = ScalarRule | ((BytesRule | ObjectRule | ArrayRule | VariantRule | Reference) & { readonly nullable?: true })

export class DefinitionError extends Error {
  override name = 'DefinitionError'
}

export function checkCases(values: readonly unknown[], path: string): asserts values is [string, ...string[]] {
  if (!values.length || values.some(value => typeof value !== 'string' || !value.length)
    || new Set(values).size !== values.length) {
    throw new DefinitionError(`${path} requires one or more distinct nonempty strings.`)
  }
}

export function checkBounds(
  path: string, min: number, max: number, length: boolean,
) {
  for (const bound of [min, max]) {
    if (!Number.isSafeInteger(bound) || (length && bound < 0)) {
      throw new DefinitionError(
        `${path} requires ${length ? 'a nonnegative ' : 'a '}safe integer. Received ${String(bound)}.`,
      )
    }
  }
  if (min > max) {
    throw new DefinitionError(`${path} has a minimum of ${min} above its maximum of ${max}. Lower the minimum or raise the maximum.`)
  }
}


export function checkNumberBounds(path: string, min: number, max: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw new DefinitionError(`${path} requires finite bounds.`)
  if (min > max) throw new DefinitionError(`${path} has a minimum of ${min} above its maximum of ${max}.`)
}

export function checkDecimal(precision: number, scale: number, path: string) {
  if (!Number.isInteger(precision) || precision < 1 || precision > 1000 ||
      !Number.isInteger(scale) || scale < 0 || scale > precision) {
    throw new DefinitionError(`${path} requires precision 1…1000 and scale 0…precision. Try decimal(10, 2).`)
  }
}

export function wideRange(kind: WideKind, n: bigint) {
  return kind === 'bigInteger' || (kind === 'int64'
    ? n >= -9223372036854775808n && n <= 9223372036854775807n
    : n >= 0n && n <= 18446744073709551615n)
}

export function wideLiteral(text: string) {
  return /^(?:0|-?[1-9][0-9]*)$/.test(text)
}

export function checkWide(rule: WideRule, path: string) {
  const { kind, minimum, maximum } = rule
  for (const bound of [minimum, maximum]) {
    if (bound !== undefined && (typeof bound !== 'string' || !wideLiteral(bound) || !wideRange(kind, BigInt(bound)))) {
      throw new DefinitionError(`${path} needs a decimal integer within the ${kind} range.`)
    }
  }
  if (minimum !== undefined && maximum !== undefined && BigInt(minimum) > BigInt(maximum)) {
    throw new DefinitionError(`${path} has a minimum of ${minimum} above its maximum of ${maximum}.`)
  }
}

export function checkTextTest(test: TextTest, path: string) {
  if (test.op === 'trimmed') return
  if (typeof test.value !== 'string' || !test.value || /[\ud800-\udfff]/u.test(test.value)) {
    throw new DefinitionError(`${path} expects a nonempty string of Unicode scalar values.`)
  }
}

export function checkBrandTests(rule: TextRule, path: string) {
  if (rule.format !== 'uuid' && rule.format !== 'ulid' && rule.format !== 'hostname') return
  for (const test of rule.tests ?? []) {
    if (test.op === 'trimmed') continue
    const canonical = rule.format === 'ulid' ? test.value.toUpperCase() : test.value.toLowerCase()
    if (test.value !== canonical) {
      throw new DefinitionError(`${path} needs ${test.op}() in the canonical letter case of the branded ${rule.format}.`)
    }
  }
}

export function checkBrand(brand: string, path: string) {
  if (typeof brand !== 'string' || !/^[A-Z][a-zA-Z0-9]*$/.test(brand)) {
    throw new DefinitionError(`${path} requires a PascalCase name such as MemberId.`)
  }
}

export function checkComparison(fields: readonly Field[], check: Comparison, path: string) {
  const left = fields.find(f => f.name === check.field)?.value
  const right = fields.find(f => f.name === check.other)?.value
  if (!left || !right || check.field === check.other || !operators.includes(check.op)) {
    throw new DefinitionError(`${path} expects two different fields and a comparison operator (${operators.join(', ')}).`)
  }
  if (left.kind === 'decimal' && right.kind === 'decimal' && left.scale === right.scale) return
  if (left.kind === 'integer' || left.kind === 'number' || left.kind === 'instant' ||
      left.kind === 'int64' || left.kind === 'uint64' || left.kind === 'bigInteger') {
    if (left.kind === right.kind) return
  }
  if (left.kind === 'text' && right.kind === 'text' && !left.brand && !right.brand && left.format === right.format) {
    if (left.format === 'date' || left.format === 'time' || left.format === 'dateTime'
        || check.op === '==' || check.op === '!=') return
  }
  throw new DefinitionError(`${path} requires compatible operands. Use the same numeric or date/time type and matching decimal scales. Text supports equality only.`)
}

export function supportsText(rule: Rule) {
  return ['integer', 'number', 'int64', 'uint64', 'bigInteger', 'decimal', 'instant'].includes(rule.kind)
}

export function checkTextFields(fields: readonly Field[], names: readonly string[], path: string) {
  if (new Set(names).size !== names.length) {
    throw new DefinitionError(`${path} expects distinct numeric keys or instants.`)
  }
  for (const name of names) {
    const field = fields.find(f => f.name === name)
    if (!field || !supportsText(field.value)) {
      throw new DefinitionError(`${path} needs an integer or number, a fixed decimal, or an instant. Check "${name}".`)
    }
    if (field.default !== undefined || (field.optional && field.value.nullable)) {
      throw new DefinitionError(`${path} cannot infer what blank means for "${name}". Use one of optional() or nullable() without a default.`)
    }
  }
}
