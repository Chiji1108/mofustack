export const languages = ['swift', 'kotlin', 'rust'] as const
export type Native = (typeof languages)[number]
export const nativeFiles = { swift: 'Models.swift', kotlin: 'Models.kt', rust: 'models.rs' } as const
export const names = { swift: 'Swift', kotlin: 'Kotlin', rust: 'Rust', typescript: 'TypeScript' } as const
export const config = {
  codecs: false,
  ordering: false,
  kotlinPackage: 'dev.mofustack.generated',
  rustCrate: 'mofu-models',
}

export const samples = {
  profile: {
    title: ['Profile', 'プロフィール'],
    source: `const Profile = object({
  name: text().nonempty(),
  avatar: emoji().default('🐾'),
  birthday: date().optional(),
})`,
    value: { name: 'Mofu', birthday: '2024-02-29' },
  },
  invoice: {
    title: ['Exact values', '正確な値'],
    source: `const Invoice = object({
  id: uint64(),
  amount: decimal(24, 2).min('0'),
  currency: enumOf('USD', 'EUR', 'JPY'),
  paidAt: instant(),
})`,
    value: {
      id: '18446744073709551615',
      amount: '9007199254740993.5',
      currency: 'USD',
      paidAt: '2028-03-01T08:00:00.123456789+09:00',
    },
  },
  reaction: {
    title: ['Reactions', 'リアクション'],
    source: `const Reaction = object({
  icon: emoji(),
  count: uint32().min(1).default(1),
})`,
    value: { icon: '👨‍👩‍👧‍👦' },
  },
  workshop: {
    title: ['Nested models', '入れ子のモデル'],
    source: `const Speaker = object({
  name: text().nonempty(),
  email: email(),
})

const Workshop = object({
  title: text().trimmed().nonempty(),
  speakers: array(Speaker).min(1),
  startsOn: date(),
  endsOn: date(),
}).compare('endsOn', '>=', 'startsOn')`,
    value: {
      title: 'Print club',
      speakers: [{ name: 'Ema', email: 'ema@example.org' }],
      startsOn: '2028-03-01',
      endsOn: '2028-03-02',
    },
  },
  patch: {
    title: ['Partial updates', '部分更新'],
    source: `const Member = object({
  id: uuid().brand('MemberId'),
  name: text().nonempty(),
  bio: text().max(250).nullable(),
})

const MemberPatch = Member.omit('id').partial()`,
    value: { bio: null },
  },
  event: {
    title: ['Event editor', 'イベント編集'],
    source: `export const Event = object({
  title: text().nonempty(),
  capacity: integer().min(1).max(200),
})
export const EventForm = form(Event)`,
    value: { title: 'Print club', capacity: 12 },
  },
  ticket: {
    title: ['Form inputs', 'フォームの入力'],
    source: `const Ticket = object({
  title: text().nonempty(),
  count: integer().min(1).max(50),
  price: decimal(10, 2).min('0'),
})
const TicketForm = form(Ticket)`,
    value: { title: 'Print club', count: 2, price: '12.5' },
  },
} as const

export type Sample = keyof typeof samples
export const keys = Object.keys(samples) as Sample[]
