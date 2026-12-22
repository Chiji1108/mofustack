import {
  checkBounds, checkWide, DefinitionError, wideLiteral, wideRange, type BytesRule,
  type DecimalRule, type InstantRule, type WideKind, type WideRule,
} from './rules.js'
import { checkDecimalRule, coefficient, readDecimal } from './decimal.js'
import { implementation } from './exact.js'
import { integer, ScalarSchema, Schema } from './schema.js'
import { date, time } from './formats.js'
import { decodeBase64 } from './base64.js'

function noArguments(call: string, count: number) {
  if (count !== 0) throw new DefinitionError(call + ' takes no arguments.')
}

/** A 32-bit integer still fits exactly into a JavaScript number. */
export function int32() {
  noArguments('int32()', arguments.length)
  return integer().min(-2147483648).max(2147483647)
}

export function uint32() {
  noArguments('uint32()', arguments.length)
  return integer().min(0).max(4294967295)
}

export class WideSchema<K extends WideKind> extends ScalarSchema<bigint, WideRule<K>> {
  constructor(rule: WideRule<K>) {
    checkWide(rule, rule.kind + '()')
    const { kind, minimum, maximum } = rule
    const min = minimum === undefined ? undefined : BigInt(minimum)
    const max = maximum === undefined ? undefined : BigInt(maximum)
    super(implementation(rule, (input, json) => {
      if (json) {
        if (typeof input !== 'string') return { code: 'type.text' }
        if (!wideLiteral(input)) return { code: 'integer.syntax' }
        if (kind !== 'bigInteger' && input.length > 20) return { code: kind === 'int64' ? 'int64.range' : 'uint64.range' }
        input = BigInt(input)
      }
      if (typeof input !== 'bigint') return { code: 'type.bigint' }
      if (!wideRange(kind, input)) return { code: kind === 'int64' ? 'int64.range' : 'uint64.range' }
      if (min !== undefined && input < min) return { code: 'wide.minimum', limit: String(min) }
      if (max !== undefined && input > max) return { code: 'wide.maximum', limit: String(max) }
      return { value: input }
    }))
  }

  min(value: bigint): WideSchema<K> {
    this.check(value, arguments.length)
    const min = this.rule.minimum
    return new WideSchema({ ...this.rule, minimum: min !== undefined && BigInt(min) > value ? min : String(value) })
  }

  max(value: bigint): WideSchema<K> {
    this.check(value, arguments.length)
    const max = this.rule.maximum
    return new WideSchema({ ...this.rule, maximum: max !== undefined && BigInt(max) < value ? max : String(value) })
  }

  private check(value: bigint, count: number) {
    if (count !== 1 || typeof value !== 'bigint' || !wideRange(this.rule.kind, value)) {
      throw new DefinitionError(`${this.rule.kind}() expects one bigint bound within range. Try .min(0n).`)
    }
  }
}

/** Signed 64-bit value. JSON uses a decimal string. */
export function int64() {
  noArguments('int64()', arguments.length)
  return new WideSchema({ kind: 'int64' })
}

/** Unsigned 64-bit value. JSON uses a decimal string. */
export function uint64() {
  noArguments('uint64()', arguments.length)
  return new WideSchema({ kind: 'uint64' })
}

/** Arbitrary precision integer, limited only by the host and input resources. */
export function bigInteger() {
  noArguments('bigInteger()', arguments.length)
  return new WideSchema({ kind: 'bigInteger' })
}

declare const decimalType: unique symbol
/** Canonical fixed-scale decimal text. No binary floating point conversion occurs. */
export type Decimal<P extends number = number, S extends number = number> =
  string & { readonly [decimalType]: readonly [P, S] }

export interface FixedRule<P extends number, S extends number> extends DecimalRule {
  readonly precision: P
  readonly scale: S
}

export class DecimalSchema<P extends number, S extends number> extends ScalarSchema<Decimal<P, S>, FixedRule<P, S>, string> {
  constructor(rule: FixedRule<P, S>) {
    checkDecimalRule(rule, 'decimal()')
    const { minimum, maximum } = rule
    const min = minimum === undefined ? undefined : coefficient(minimum)
    const max = maximum === undefined ? undefined : coefficient(maximum)
    super(implementation(rule, input => {
      const parsed = readDecimal(input, rule)
      if ('code' in parsed || (min === undefined && max === undefined)) return parsed
      const value = coefficient(parsed.value)
      if (min !== undefined && value < min) return { code: 'decimal.minimum', limit: minimum! }
      if (max !== undefined && value > max) return { code: 'decimal.maximum', limit: maximum! }
      return parsed
    }))
  }

  /** Inclusive bound expressed as decimal text. Never rounded or converted to a number. */
  min(value: string): DecimalSchema<P, S> {
    return this.bound('minimum', value, arguments.length)
  }

  max(value: string): DecimalSchema<P, S> {
    return this.bound('maximum', value, arguments.length)
  }

  private bound(key: 'minimum' | 'maximum', value: string, count: number): DecimalSchema<P, S> {
    const parsed = readDecimal(value, this.rule)
    if (count !== 1 || 'code' in parsed) {
      throw new DefinitionError(`decimal(${this.rule.precision}, ${this.rule.scale}) requires one exact ${key} string.`)
    }
    const current = this.rule[key]
    if (current !== undefined && (key === 'minimum'
      ? coefficient(current) >= coefficient(parsed.value) : coefficient(current) <= coefficient(parsed.value))) return this
    return new DecimalSchema({ ...this.rule, [key]: parsed.value })
  }
}

export function decimal<const P extends number, const S extends number>(precision: P, scale: S) {
  if (arguments.length !== 2) throw new DefinitionError('Use decimal(precision, scale), for example decimal(10, 2).')
  return new DecimalSchema({ kind: 'decimal', precision, scale })
}

declare const instantType: unique symbol
/** UTC instant, YYYY-MM-DDTHH:mm:ss.fffffffffZ. */
export type Instant = string & { readonly [instantType]: true }

/** An instant needs a known offset. Calendar conversion operates on whole seconds only. */
export function instant(): ScalarSchema<Instant, InstantRule, string> {
  noArguments('instant()', arguments.length)
  return new ScalarSchema<Instant, InstantRule, string>(implementation({ kind: 'instant' }, input => {
    if (typeof input !== 'string') return { code: 'type.text' }
    const match = /^([0-9]{4}-[0-9]{2}-[0-9]{2})T([0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.([0-9]{1,9}))?(Z|[+-][0-9]{2}:[0-9]{2})$/.exec(input)
    if (!match || !date(match[1]!) || !time(match[2]!)) return { code: 'instant.syntax' }
    const zone = match[4]!
    if (zone === '-00:00' || (zone !== 'Z' && !time(zone.slice(1)))) return { code: 'instant.syntax' }
    const utc = zone === 'Z' ? input.slice(0, 19) : new Date(input.slice(0, 19) + zone).toISOString().slice(0, 19)
    if (utc.startsWith('0000') || utc.startsWith('+') || utc.startsWith('-')) return { code: 'instant.range' }
    return { value: utc + '.' + (match[3] ?? '').padEnd(9, '0') + 'Z' }
  }))
}

export class BytesSchema extends Schema<Uint8Array, Uint8Array, BytesRule> {
  constructor(rule: BytesRule) {
    const { minLength, maxLength } = rule
    super(implementation(rule, (input, json) => {
      if (json) {
        if (typeof input !== 'string') return { code: 'type.text' }
        input = decodeBase64(input)
        if (!input) return { code: 'bytes.base64' }
      }
      if (!(input instanceof Uint8Array)) return { code: 'type.bytes' }
      if (minLength !== undefined && input.length < minLength) return { code: 'bytes.minLength', limit: minLength }
      if (maxLength !== undefined && input.length > maxLength) return { code: 'bytes.maxLength', limit: maxLength }
      return { value: json ? input : new Uint8Array(input) }
    }))
  }

  min(n: number): BytesSchema {
    if (arguments.length !== 1) throw new DefinitionError('bytes().min() expects one byte count.')
    checkBounds('bytes().min()', n, this.rule.maxLength ?? Number.MAX_SAFE_INTEGER, true)
    return new BytesSchema({ ...this.rule, minLength: Math.max(n, this.rule.minLength ?? 0) })
  }
  max(n: number): BytesSchema {
    if (arguments.length !== 1) throw new DefinitionError('bytes().max() expects one byte count.')
    checkBounds('bytes().max()', this.rule.minLength ?? 0, n, true)
    return new BytesSchema({ ...this.rule, maxLength: Math.min(n, this.rule.maxLength ?? n) })
  }
  length(n: number): BytesSchema {
    if (arguments.length !== 1) throw new DefinitionError('bytes().length() expects one byte count.')
    return this.min(n).max(n)
  }
}

export function bytes() {
  noArguments('bytes()', arguments.length)
  return new BytesSchema({ kind: 'bytes' })
}
