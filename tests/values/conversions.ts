import {
  decimal, fromDate, fromEpochNanoseconds, instant, roundDecimal, toDate, ValidationError,
} from '@mofustack/schema'

// These are opt-in application conversions. The normal model must still reject excess precision.
const targets = [decimal(24, 2), decimal(5, 2), decimal(2, 2), decimal(3, 0)]
const modes = ['halfEven', 'halfAway', 'truncate'] as const

/** Independent integer division oracle. Keep the remainder until the rounding decision. */
function expectedAmount(raw: string, precision: number, scale: number, mode: typeof modes[number]) {
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(raw)
  if (!match) return 'decimal.syntax'
  const fraction = match[3] ?? ''
  const denominator = 10n ** BigInt(fraction.length)
  const numerator = BigInt(match[2]! + fraction) * 10n ** BigInt(scale)
  let units = numerator / denominator
  const twice = 2n * (numerator % denominator)
  if (mode !== 'truncate' &&
      (twice > denominator || (twice === denominator && (mode === 'halfAway' || units % 2n)))) units++
  if (units >= 10n ** BigInt(precision)) return 'decimal.precision'
  const sign = units && match[1] ? '-' : ''
  const digits = String(units).padStart(scale + 1, '0')
  return sign + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
}

function amount(raw: string) {
  const expected = targets.flatMap(({ rule }) => modes.map(mode => expectedAmount(raw, rule.precision, rule.scale, mode)))
  return { id: 'amount ' + raw, wire: JSON.stringify(['amount', raw]), expected }
}

function milliseconds(ns: bigint) {
  const when = fromEpochNanoseconds(ns)
  const floor = (ns < 0n ? ns - 999_999n : ns) / 1_000_000n
  const exact = ns % 1_000_000n === 0n ? String(floor) : '-'
  return { id: String(ns) + 'ns', wire: JSON.stringify(['instant', when]),
    expected: [exact, String(floor), fromEpochNanoseconds(floor * 1_000_000n)] }
}

/** Run the same user-facing operations on Node and in each browser engine. */
export function convert(wire: string) {
  const [kind, raw]: [string, string] = JSON.parse(wire)
  if (kind === 'instant') {
    const time = instant().parse(raw)
    let exact: string
    try { exact = String(toDate(time).getTime()) }
    catch (error) {
      if (!(error instanceof RangeError)) throw error
      exact = '-'
    }
    const date = toDate(time, { precision: 'floor' })
    return [exact, String(date.getTime()), fromDate(date)]
  }
  return targets.flatMap(target => modes.map(mode => {
    try { return roundDecimal(raw, target, mode) }
    catch (error) {
      if (!(error instanceof ValidationError)) throw error
      return error.issues[0]!.code
    }
  }))
}

export function conversionMatrix() {
  const samples = ['', '-', '+1', ' 1', '1 ', '１２', '.5', '0.', '3e4', '1.2.3', '1\n',
    '0', '-0', '1234567890123456789012.995', '9999999999999999999999.995',
    '-9999999999999999999999.999', '0.005' + '0'.repeat(1000) + '1', '9'.repeat(1000)]
  for (const prefix of ['', '-']) for (const whole of ['0', '000', '1', '2', '99', '998', '999', '9007199254740993']) {
    for (const tail of ['000', '00499', '005', '0050', '00501', '015', '095', '499', '500', '501', '99499', '995', '999']) {
      samples.push(prefix + whole + '.' + tail)
    }
  }
  const times = [-62_135_596_800_000_000_000n, 253_402_300_799_999_999_999n]
  for (const second of [-2n, -1n, 0n, 1n, 951782400n]) {
    for (const part of [0n, 1n, 999_999n, 1_000_000n, 123_456_789n, 999_999_999n]) {
      times.push(second * 1_000_000_000n + part)
    }
  }
  return [...samples.map(amount), ...times.map(milliseconds)]
}
