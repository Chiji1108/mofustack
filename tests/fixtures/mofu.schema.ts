import { form } from '@mofustack/forms'
import { bigInteger, bytes, decimal, instant, int32, int64, uint32, uint64 } from '@mofustack/schema'
import { array, base64, boolean, emoji, hostname, ipv4, slug, ulid, date, dateTime, email, enumOf, integer, number, object, text, time, url, uuid, variant } from '@mofustack/schema'
import { Event, Member } from '../../examples/workshop/mofu.schema.ts'
export * from '../../examples/workshop/mofu.forms.ts'
import { Profile } from '../../examples/profile/mofu.schema.ts'

export const ProfilePatch = Profile.partial()

export const Roster = object({
  members: array(object({
    displayName: text().length(2),
    verified: boolean(),
    points: integer().optional(),
  })).min(1).max(2),
  labels: array(text().nullable()).optional(),
  active: boolean().nullable().optional(),
})

export { Profile }
export { Avatar, Reaction, Channel } from '../../examples/reactions/mofu.schema.ts'

export const Visibility = enumOf('private', 'team', 'public')

export const Settings = object({
  visibility: Visibility.default('private'),
  retries: integer().min(0).max(3).default(0),
  caption: text().max(32).nullable().default('Hi 🐾'),
  active: boolean().default(true),
})

export const SettingsPatch = Settings.partial()

// Exercise keyword escaping, source literals, and nullable array elements.
export const WireCases = object({
  init: text().optional(),
  validate: text().optional(),
  validated: text().optional(),
  evaluate: text().optional(),
  apiKey: text().optional(),
  inout: boolean().optional(),
  type: text().default('🐾 "$value"\n\\\u0000'),
  class: integer().default(-7),
  when: boolean().nullable().default(null),
  state: enumOf('newUser', 'teamLead', 'away').nullable().default(null),
  nested: array(array(integer().nullable()).nullable()).optional(),
})

// Repeated field names in a parent and its children must have independent comparisons.
const Period = Event.pick('startsOn', 'endsOn')
export const Schedule = Period.extend({ periods: array(Period) })

export const Formats = object({
  payload: base64().optional(),
  address: ipv4().optional(),
  domain: hostname().min(3).endsWith('.org').optional(),
  label: slug().optional(),
  ref: ulid().optional(),
  mail: email().optional(),
  site: url().optional(),
  key: uuid().optional(),
  day: date().optional(),
  clock: time().optional(),
  instant: dateTime().optional(),
  score: number().min(-1.25).max(2.5).optional(),
})

export const Range = object({
  start: dateTime(),
  finish: dateTime(),
  low: number().nullable(),
  high: number(),
  pin: text(),
  confirm: text(),
}).compare('finish', '>=', 'start').compare('high', '>', 'low').compare('confirm', '==', 'pin')

export const ContactMethod = variant('method', {
  member: Member,
  guest: object({ displayName: text().nonempty() }),
})

// Swift's Optional also has a none, and Kotlin code inside a variant returns Boolean.
export const Answer = variant('kind', {
  none: object({}),
  boolean: object({ value: boolean() }),
})

export const ContactList = object({
  owner: Member.nullable(),
  contacts: array(ContactMethod.nullable()).min(1),
})

export const Quote = object({
  amount: number().min(0.25).max(1500),
  ceiling: number().min(0),
  seats: integer().min(1).max(200),
  label: text().nonempty(),
}).compare('amount', '<=', 'ceiling')

export const QuoteForm = form(Quote)

export const Limits = object({
  low: integer().min(0).optional(),
  high: integer().max(200).nullable(),
  fee: number().min(0).nullable(),
}).compare('high', '>=', 'low')
export const LimitsForm = form(Limits)

export { Receipt, ReceiptId, ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'

export const ExactValues = object({
  i: int64().optional(),
  u: uint64().optional(),
  huge: bigInteger().optional(),
  narrow: int32().optional(),
  count: uint32().optional(),
  bounded: int64().min(-9007199254740993n).max(9007199254740993n).optional(),
  serial: uint64().min(7n).max(18446744073709551614n).optional(),
  ref: bigInteger().min(-999999999999999999999999999999n).max(888888888888888888888888888888n).optional(),
  price: decimal(5, 2).optional(),
  charge: decimal(24, 2).min('-10.00').max('9007199254740993.01').optional(),
  adjustments: array(decimal(5, 2).min('-1.50').max('1.50').nullable()).optional(),
  flat: decimal(3, 0).max('-1').optional(),
  fraction: decimal(2, 2).optional(),
  units: decimal(5, 0).optional(),
  at: instant().optional(),
  bin: bytes().min(1).max(5).optional(),
  items: array(array(int64().nullable()).nullable()).nullable().optional(),
  files: array(bytes().nullable()).optional(),
  maybe: uint64().nullable().optional(),
})

export const ValueRange = object({
  low: decimal(6, 2).optional(),
  high: decimal(10, 2).optional(),
  start: instant().optional(),
  finish: instant().nullable().optional(),
  min: bigInteger().optional(),
  max: bigInteger().optional(),
  left: int64().optional(),
  right: int64().optional(),
  key: uuid().optional(),
  match: uuid().optional(),
}).compare('high', '>=', 'low').compare('finish', '>', 'start')
  .compare('max', '>=', 'min').compare('right', '!=', 'left').compare('match', '==', 'key')

export const Wallet = object({
  balance: int64().default(0n),
  limit: int64().default(-9223372036854775808n),
  points: uint64().nullable().default(18446744073709551615n),
  serial: bigInteger().default(100000000000000000000000000000000000007n),
  fee: decimal(24, 2).min('0').default('000.0'),
  ceiling: decimal(24, 2).nullable().default('9007199254740993.01'),
  credit: decimal(5, 2).nullable().default(null),
  cutoff: instant().default('1970-01-01T08:59:59.999999999+09:00'),
  closedAt: instant().nullable().default(null),
}).compare('balance', '>=', 'limit').compare('fee', '<=', 'ceiling')
export const Journal = object({
  version: integer().default(1),
  entries: array(variant('kind', {
    account: Wallet,
    config: Settings,
    memo: object({ text: text().default(''), reply: text().nullable().optional() }),
  })),
})
export const WalletPatch = Wallet.partial()
export const WalletForm = form(Wallet)

export const Ledger = object({
  balance: int64(),
  sequence: uint64().optional(),
  code: bigInteger().nullable(),
  fee: decimal(6, 2).min('0').nullable(),
  ceiling: decimal(12, 2),
  at: instant(),
  until: instant().optional(),
}).compare('fee', '<=', 'ceiling').compare('until', '>', 'at')
export const LedgerForm = form(Ledger)

export const TextCases = object({
  sock: text().trimmed().startsWith('🐾').includes('e').endsWith('!').optional(),
  prefix: text().startsWith('é').optional(),
  suffix: text().endsWith('é').optional(),
  contains: text().includes('é').optional(),
  escaped: text().includes('`"${0}\\\n\0').optional(),
  handle: text().trimmed().startsWith('@').brand('Handle').optional(),
  trimmed: text().trimmed().optional(),
  payload: base64().optional(),
  ip: ipv4().optional(),
  host: hostname().optional(),
  otherHost: hostname().optional(),
  domain: hostname().min(3).endsWith('.org').optional(),
  label: slug().optional(),
  ref: ulid().optional(),
  otherRef: ulid().optional(),
  server: hostname().brand('ServerName').optional(),
  code: ulid().brand('ProjectId').optional(),
  faces: array(emoji().nullable()).optional(),
  slot: time().brand('Slot').optional(),
  tags: array(text().brand('LabelId')).optional(),
}).compare('otherHost', '==', 'host').compare('otherRef', '==', 'ref')
