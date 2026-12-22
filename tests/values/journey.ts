// Portable stress data for future storage and transport adapters. No driver dependencies.
import { fromEpochNanoseconds, fromUnscaled } from '@mofustack/schema'
import { Receipt, ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'

const sizes = [0, 1, 2, 3, 4, 7, 127, 255, 256, 4095, 4096]
const ratios = [
  -0, 1, -1, 0.1, 0.1 + 0.2, Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE,
  2 ** -1022, 1 + Number.EPSILON, 0.9999999999999999, 2 ** 53, -(2 ** 60), 1.0000000000000002, -0.05,
]
const balances = [-(2n ** 63n), 2n ** 63n - 1n, 9007199254740993n, -9007199254740993n, 0n, 1n, -1n]
const sequences = [2n ** 64n - 1n, 0n, 1n, 2n ** 63n, 2n ** 63n - 1n, 2n ** 53n + 1n, 255n, 256n, 65536n]
const prices = [0n, 1n, -1n, 999n, -1000n, 1000n, -999n, 12345n, -15n, 10n ** 24n - 1n, -(10n ** 24n - 1n)]
const references = [0n, -1n, 1n, -11n, 9n, 11n, -9n, 10n ** 38n + 7n, -(10n ** 60n + 11n), 10n ** 500n]
const times = [
  -1n, 0n, 1n, 123456789n, -62135596800000000000n, 253402300799999999999n,
  -1000000001n, 951782400987654321n, 946684799999999999n,
]
const titles = ['é', 'e\u0301', 'A\0B', 'A', 'A\0A', '𐀀', '\uE000', '🐾', '木版画', '🧑🏽‍🔬', '🦝'.repeat(120)]
const clocks = ['09:00', '09:00:00', '00:00:00', '00:00', '23:59:59', '09:00:01']
const at = <T>(values: T[], index: number): T => values[index % values.length]!

export function journeyRows() {
  return Array.from({ length: 48 }, (_, i) => Receipt.parse({
    id: 'DCB5F442-705A-4EAA-9786-' + i.toString(16).padStart(12, '0'),
    title: at(titles, i),
    seats: i % 3 ? Number.MAX_SAFE_INTEGER - i + 1 : 0,
    balance: at(balances, i), sequence: at(sequences, i),
    reference: at(references, i), price: fromUnscaled(at(prices, i), 24, 2),
    ...(i % 3 && { currency: i % 2 ? 'jpy' : 'eur' }),
    ratio: at(ratios, i), paid: !!(i % 2),
    day: at(['0001-01-01', '2000-02-29', '9999-12-31'], i), opens: at(clocks, i),
    createdAt: fromEpochNanoseconds(at(times, i)),
    ticket: Uint8Array.from({ length: at(sizes, i) }, (_, index) => (index * 197 + i) & 255),
    ...(i % 4 && { memo: at(['', null, '', 'a\0🐾'], i) }),
  }))
}

export function journeyPatches() {
  return [
    {}, { memo: 'ready', paid: true, seats: 3, ticket: Uint8Array.of(1, 2, 3) },
    { memo: null }, {}, { memo: '', paid: false, seats: 0, balance: 0n, sequence: 0n, ratio: 0, ticket: new Uint8Array() },
    { price: '0.000', opens: '09:00:00', currency: 'usd' },
    { price: '9999999999999999999999.99', sequence: 2n ** 64n - 1n, balance: -(2n ** 63n), currency: 'eur' },
    { createdAt: '2000-03-01T00:00:00.000000001+09:00', reference: 10n ** 200n + 3n, day: '2000-02-29', title: 'A\0B' },
    { memo: null, price: '-0.01', paid: true, seats: Number.MAX_SAFE_INTEGER },
  ].map(p => ReceiptPatch.parse(p))
}

export function journeySaves(original: Receipt, patches: ReceiptPatch[]) {
  let current = original
  return patches.map(change => (current = ReceiptPatch.applyTo(current, change)))
}

// The expected minimal operation after each save, independent of any adapter or diff implementation.
export const journeyDiffKeys = [
  [],
  ['seats', 'paid', 'ticket', 'memo'],
  ['memo'],
  [],
  ['seats', 'balance', 'sequence', 'paid', 'ticket', 'memo'],
  [], // "09:00:00", the same amount and the original currency
  ['balance', 'sequence', 'price', 'currency'],
  ['title', 'reference', 'day', 'createdAt'],
  ['seats', 'price', 'paid', 'memo'],
] as const satisfies readonly (readonly (keyof ReceiptPatch)[])[]
