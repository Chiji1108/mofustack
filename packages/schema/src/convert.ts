import { decimal, instant, type Decimal, type DecimalSchema, type Instant } from './values.js'
import { coefficient } from './decimal.js'
import { trimText } from './formats.js'
import { checkDecimal } from './rules.js'
import { isDeclaration } from './schema.js'

const billion = 1_000_000_000n

export function epochNanoseconds(value: Instant): bigint {
  const utc = instant().parse(value)
  return BigInt(Date.parse(utc.slice(0, 19) + 'Z')) * 1_000_000n + BigInt(utc.slice(20, 29))
}

export function fromEpochNanoseconds(value: bigint): Instant {
  if (typeof value !== 'bigint' || value < -62135596800n * billion || value >= 253402300800n * billion) {
    throw new RangeError('UTC instant must fall within years 0001 to 9999.')
  }
  const fraction = (value % billion + billion) % billion
  const utc = new Date(Number((value - fraction) / billion) * 1000).toISOString()
  return instant().parse(utc.slice(0, 20) + String(fraction).padStart(9, '0') + 'Z')
}

/** Millisecond conversion fails on any sub-millisecond remainder unless explicitly floored. */
export function toDate(value: Instant, options?: { precision: 'floor' }) {
  const ns = epochNanoseconds(value)
  const lost = (ns % 1_000_000n + 1_000_000n) % 1_000_000n
  if (lost && options?.precision !== 'floor') throw new RangeError('Date would lose precision. Pass { precision: "floor" } to discard sub-milliseconds.')
  return new Date(Number((ns - lost) / 1_000_000n))
}

export function fromDate(value: Date): Instant {
  return instant().parse(value.toISOString())
}

export function toSafeNumber(value: bigint) {
  if (typeof value !== 'bigint' || !Number.isSafeInteger(Number(value))) throw new RangeError('Integer exceeds the safe number range. Keep it as bigint.')
  return Number(value)
}

export function unscaled(value: Decimal) {
  return coefficient(value)
}

function scaled(value: bigint, scale: number) {
  const sign = value < 0n ? '-' : ''
  const digits = String(value < 0n ? -value : value).padStart(scale + 1, '0')
  return scale ? sign + digits.slice(0, -scale) + '.' + digits.slice(-scale) : sign + digits
}

export function fromUnscaled<const P extends number, const S extends number>(value: bigint, precision: P, scale: S) {
  checkDecimal(precision, scale, 'fromUnscaled()')
  if (typeof value !== 'bigint') throw new TypeError('Use a bigint coefficient.')
  return decimal(precision, scale).parse(scaled(value, scale))
}

export type RoundingMode = 'halfEven' | 'halfAway' | 'truncate'

/** Round into a declared decimal, checking precision and bounds after any carry. */
export function roundDecimal<P extends number, S extends number>(
  value: string, target: DecimalSchema<P, S>, mode: RoundingMode,
): Decimal<P, S>
/** Round to a number of places without imposing a precision or a range. */
export function roundDecimal(value: string, places: number, mode: RoundingMode): string
export function roundDecimal(value: string, target: number | DecimalSchema<number, number>, mode: RoundingMode) {
  const schema = typeof target === 'number' ? undefined : target
  if (typeof target !== 'number' && (!isDeclaration(target, 'schema') || target.rule.kind !== 'decimal')) {
    throw new TypeError('Specify a decimal schema or a number of fractional digits.')
  }
  const scale = typeof target === 'number' ? target : target.rule.scale
  checkDecimal(1000, scale, 'roundDecimal()')
  if (mode !== 'halfEven' && mode !== 'halfAway' && mode !== 'truncate') throw new TypeError('Choose halfEven, halfAway or truncate.')
  if (typeof value !== 'string' || !/^-?[0-9]+(?:\.[0-9]+)?$/.test(value)) {
    if (schema) return schema.parse(value)
    throw new TypeError('Expected decimal text.')
  }
  const [whole, fraction = ''] = value.replace(/^-?0*/, '').split('.')
  // An oversized integer part cannot shrink through rounding. Avoid constructing an unbounded coefficient.
  if (schema && whole!.length > schema.rule.precision - scale) return schema.parse(value)
  let coefficient = BigInt((whole || '0') + fraction.slice(0, scale).padEnd(scale, '0'))
  const discarded = fraction.slice(scale)
  const tie = /^50*$/.test(discarded)
  if (mode !== 'truncate' && (tie ? mode === 'halfAway' || coefficient % 2n === 1n : discarded > '5')) coefficient++
  const text = scaled(value.startsWith('-') ? -coefficient : coefficient, scale)
  return schema ? schema.parse(text) : text
}

export type TextStep = 'trim' | 'asciiLower' | 'asciiUpper'

/** Explicit, ordered input cleanup. Case conversion changes only ASCII A–Z or a–z. */
export function normalizeText(value: string, ...steps: [TextStep, ...TextStep[]]): string {
  if (typeof value !== 'string' || !steps.length) throw new TypeError('Specify text and at least one normalization step.')
  for (const step of steps) {
    switch (step) {
      case 'trim': value = trimText(value); break
      case 'asciiLower': value = value.replace(/[A-Z]/g, c => c.toLowerCase()); break
      case 'asciiUpper': value = value.replace(/[a-z]/g, c => c.toUpperCase()); break
      default: throw new TypeError('Choose trim, asciiLower or asciiUpper.')
    }
  }
  return value
}
