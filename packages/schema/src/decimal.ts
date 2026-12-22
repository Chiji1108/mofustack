import { checkDecimal, DefinitionError, type DecimalRule } from './rules.js'

type Parts = Pick<DecimalRule, 'precision' | 'scale'>
type Parsed = { value: string } |
  { code: 'type.text' | 'decimal.syntax' | 'decimal.precision' | 'decimal.scale'; limit?: number }

/** Retain exactly scale digits. Inspect excess digits once even for very long input. */
export function readDecimal(input: unknown, { precision, scale }: Parts): Parsed {
  if (typeof input !== 'string') return { code: 'type.text' }
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(input)
  if (!match) return { code: 'decimal.syntax' }
  const whole = match[2]!.replace(/^0+/, '')
  const capacity = precision - scale
  if (whole.length > capacity) return { code: 'decimal.precision', limit: capacity }
  const fraction = match[3] ?? ''
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) return { code: 'decimal.scale', limit: scale }
  const part = fraction.slice(0, scale)
  const sign = whole || /[1-9]/.test(part) ? match[1]! : ''
  return { value: sign + (whole || '0') + (scale ? '.' + part.padEnd(scale, '0') : '') }
}

export function coefficient(canonical: string): bigint {
  return BigInt(canonical.replace('.', ''))
}

export function checkDecimalRule(rule: DecimalRule, path: string) {
  const { precision, scale, minimum, maximum } = rule
  checkDecimal(precision, scale, path)
  for (const bound of [minimum, maximum]) {
    if (bound === undefined) continue
    const parsed = readDecimal(bound, rule)
    if ('code' in parsed || parsed.value !== bound) {
      throw new DefinitionError(`${path} needs a canonical decimal(${precision}, ${scale}) bound.`)
    }
  }
  if (minimum !== undefined && maximum !== undefined && coefficient(minimum) > coefficient(maximum)) {
    throw new DefinitionError(`${path} has a minimum of ${minimum} above its maximum of ${maximum}.`)
  }
}
