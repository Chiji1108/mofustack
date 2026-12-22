import { DefinitionError, type Format, type TextRule } from './rules.js'

// Portable, deliberately narrow ASCII profiles. Avoid host URL parsers, calendars and locale.
function host(s: string, mail: boolean) {
  if (s.length === 0 || s.length > 253) return false
  const labels = s.split('.')
  if (mail && labels.length < 2) return false
  if (/^[0-9.]+$/.test(s)) {
    return !mail && labels.length === 4 && labels.every(n => /^(?:0|[1-9][0-9]{0,2})$/.test(n) && +n <= 255)
  }
  return labels.every(label => label.length > 0 && label.length <= 63 &&
    !label.startsWith('-') && !label.endsWith('-') && !/[^A-Za-z0-9-]/.test(label))
}

export function email(s: string) {
  const at = s.indexOf('@')
  if (at < 1 || at > 64 || s.length > 254) return false
  const local = s.slice(0, at)
  return !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') &&
    !/[^a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]/.test(local) && host(s.slice(at + 1), true)
}

export function url(s: string) {
  const start = /^https?:\/\//i.exec(s)?.[0].length
  if (!start || /[^A-Za-z0-9._~:/?#@!$&'()*+,;=%-]|%(?![\da-fA-F]{2})/.test(s)) return false
  const authority = s.slice(start).split(/[/?#]/, 1)[0]!
  const [domain, port, extra] = authority.split(':')
  return !!domain && extra === undefined && host(domain, false) &&
    (port === undefined || (/^\d{1,5}$/.test(port) && +port > 0 && +port <= 65535)) &&
    s.indexOf('#') === s.lastIndexOf('#')
}

export function date(s: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false
  const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8)
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
  const days = m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31
  return y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= days
}

const white = /[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/
export function isTrimmed(value: string) {
  return !value.length || (!white.test(value[0]!) && !white.test(value[value.length - 1]!))
}

export function trimText(value: string) {
  let i = 0, j = value.length
  while (i < j && white.test(value[i]!)) i++
  while (i < j && white.test(value[j - 1]!)) j--
  return value.slice(i, j)
}

// RFC 4648 section 4. Required padding, including the zero bits in the final digit.
export function base64(s: string) {
  if (s.length % 4 || /[^a-zA-Z0-9+/=]/.test(s)) return false
  const pad = s.indexOf('=')
  if (pad < 0) return true
  if (pad === s.length - 1) return 'AEIMQUYcgkosw048'.includes(s[pad - 1]!)
  return pad === s.length - 2 && s.endsWith('==') && 'AQgw'.includes(s[pad - 1]!)
}

export function ipv4(s: string) {
  return /^[0-9.]+$/.test(s) && host(s, false)
}

export function hostname(s: string) {
  return /[a-zA-Z]/.test(s) && host(s, false)
}

export function slug(s: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)
}

export function ulid(s: string) {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(s)
}

export function uuid(s: string) {
  return /^[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}$/.test(s)
}

export function time(s: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s)
}

export function dateTime(s: string) {
  return /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/.test(s) &&
    date(s.slice(0, 10))
}

type Predicate = (value: string) => boolean
const predicate = Symbol.for('@mofustack/schema/3/check')

// A format carries its own implementation. A plain text validator need not load all format checks.
export function checkedText<R extends TextRule>(rule: R, test: Predicate): R {
  return { ...rule, [predicate]: test }
}

export function validFormat(rule: TextRule & { [predicate]?: Predicate }, input: string) {
  const test = rule[predicate]
  if (!test) throw new DefinitionError('Use the original formatted text declaration to validate input.')
  return test(input)
}

export function comparable(value: string, format: Format | undefined) {
  if (format === 'uuid' || format === 'hostname') return value.toLowerCase()
  if (format === 'ulid') return value.toUpperCase()
  if (format === 'time' && value.length === 5) return value + ':00'
  if (format === 'dateTime' && value.length === 20) return value.slice(0, 19) + '.000Z'
  return value
}

export function numericText(input: string, kind: 'integer' | 'number') {
  const grammar = kind === 'integer' ? /^-?[0-9]+$/ : /^-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/
  if (!grammar.test(input)) return undefined
  return Number(input)
}
