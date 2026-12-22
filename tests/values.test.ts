import assert from 'node:assert/strict'
import { binary64Matrix } from './values/binary64.ts'
import { conversionMatrix, convert } from './values/conversions.ts'
import { test } from 'node:test'
import {
  array, bigInteger, boolean, bytes, changedFields, codec, compareValues, dateTime, decimal, DefinitionError, diff,
  epochNanoseconds, formatIssue, fromDate, fromEpochNanoseconds, fromUnscaled, instant, int32, int64, integer,
  json, number, object, orderBy, roundDecimal, sameValue, text, time, toDate, toSafeNumber, uint32, uint64, unscaled,
  uuid, ValidationError, variant,
} from '@mofustack/schema'
import { parseIR, toIR } from '@mofustack/schema/ir'
import { Receipt, ReceiptForm, ReceiptPatch } from '../examples/receipt/mofu.forms.ts'
import { ExactValues, ValueRange, Wallet, WalletForm, WalletPatch } from './fixtures/mofu.schema.ts'
import vectors from './values/vectors.json' with { type: 'json' }

test('a patch preserves binary64 bits through every finite exponent, with one zero', () => {
  const transport = json(ReceiptPatch)
  const examples = binary64Matrix()
  assert.equal(new Set(examples.map(e => e.id)).size, 2047 * 2 * 4)
  for (const { wire, expected, id } of examples) {
    const model = transport.parse(wire)
    assert.deepEqual(model, expected.value, id)
    assert.deepEqual(JSON.parse(transport.stringify(model)), expected.value, id)
  }
})

test('immutable exact defaults use JSON literals in the IR and typed values in the model', () => {
  const wallet = Wallet.create({})
  assert.equal(wallet.balance, 0n)
  assert.equal(wallet.limit, -(2n ** 63n))
  assert.equal(wallet.points, 2n ** 64n - 1n)
  assert.equal(wallet.serial, 10n ** 38n + 7n)
  assert.equal(wallet.fee, '0.00')
  assert.equal(wallet.ceiling, '9007199254740993.01')
  assert.equal(wallet.credit, null)
  assert.equal(epochNanoseconds(wallet.cutoff), -1n)
  assert.equal(wallet.closedAt, null)
  assert.equal(wallet.points, Wallet.shape.points.fallback)
  assert.equal(wallet.fee, Wallet.shape.fee.fallback)
  const wire = json(Wallet)
  assert.deepEqual(wire.parse('{}'), wallet)
  assert.deepEqual(wire.encode(wallet), vectors.Wallet[0]!.output)
  const { balance, ...missing } = wallet
  assert.equal(balance, 0n)
  assert.throws(() => Reflect.apply(wire.encode, null, [missing]), /balance .*required/)
  const patch = WalletPatch.create({})
  assert.deepEqual(patch, {})
  const paid = WalletPatch.applyTo(wallet, { balance: 3n, points: null, credit: '1' })
  assert.deepEqual(WalletPatch.applyTo(paid, patch), paid)
  assert.throws(() => WalletPatch.applyTo(paid, { limit: 4n }), /compare.gte/)
  assert.deepEqual(WalletForm.textFields, [])
  const reset = WalletForm.edit(paid).unset('balance').set('fee', '2.5')
  assert.deepEqual(reset.changedFields, ['balance', 'fee'])
  assert.deepEqual(reset.commit().saved, { ...paid, balance: 0n, fee: '2.50' })
  assert.equal(WalletForm.create({}).commit().saved?.points, wallet.points)
  const ir = toIR({ Wallet, WalletForm, WalletPatch })
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(ir))), ir)
  const base = ir.models.find(m => m.name === 'Wallet')!
  assert(base.schema.kind === 'object')
  assert.deepEqual(Object.fromEntries(base.schema.fields.map(f => [f.name, f.default])), wire.encode(wallet))
  const output = wire.schema.output()
  assert.deepEqual(output.required, Object.keys(wallet))
})

test('restoring previous output never manufactures a new default, even inside arrays, unions or edits', () => {
  const child = object({ cost: decimal(6, 2).default('10'), at: instant().nullable().default(null) })
  const sheet = object({ rows: array(variant('kind', { paid: child, free: object({}) })), note: text().optional() })
  const wire = json(sheet.output)
  const raw = { rows: [{ kind: 'free' }, { kind: 'paid' }] }
  const created = sheet.parse(raw)
  assert.deepEqual(created, { rows: [{ kind: 'free' }, { kind: 'paid', cost: '10.00', at: null }] })
  assert.deepEqual(sheet.output.parse(created), created)
  assert.deepEqual(wire.parse(wire.stringify(created)), created)
  assert.deepEqual(sheet.output.validate(raw).map(issue => issue.path), [['rows', 1, 'cost'], ['rows', 1, 'at']])
  assert.deepEqual(wire.decoder.validate(raw).map(issue => issue.code), ['required', 'required'])
  assert.deepEqual(wire.decode({ rows: [{ kind: 'paid', cost: '010', at: null }] }).rows, [created.rows[1]])
  const empty = json(Wallet.output)
  assert.deepEqual(empty.schema.input().required, Object.keys(Wallet.parse({})))
  assert.deepEqual(empty.decode(json(Wallet).encode(Wallet.create({}))), Wallet.create({}))
  assert.throws(() => empty.parse('{}'), /balance .*required/)
  assert.throws(() => toIR({ Wallet: Wallet.output }), /Wallet.*Export the model itself.*\.output/)

  // Incomplete stored data can also arrive from JavaScript. Preserve the distinction when editing.
  const { fee, ...incomplete } = Wallet.create({})
  assert.equal(fee, '0.00')
  // @ts-expect-error fee must already exist in an edited record
  assert.throws(() => WalletForm.edit(incomplete), /fee .*required/)
  // @ts-expect-error a patch may not silently replace missing stored fields with current defaults
  assert.throws(() => WalletPatch.applyTo(incomplete, {}), /fee .*required/)
  assert.throws(() => Reflect.apply(sheet.partial().applyTo, sheet.partial(), [raw, { note: 'changed' }]), /cost .*required/)
  assert.deepEqual(sheet.partial().applyTo({ rows: [] }, { rows: [{ kind: 'paid' }] }), { rows: [created.rows[1]] })
})

test('a diff reproduces the edited meaning or rejects every unrepresentable field', () => {
  const base = json(Receipt).decode(vectors.Receipt[0]!.output)
  const draft = ReceiptForm.edit(base).set('opens', '09:00:00').set('price', '125.500').set('memo', null)
  const edited = draft.commit().saved!
  assert.deepEqual(diff(ReceiptPatch, base, edited), { memo: null })
  const after = Receipt.create({ ...edited, title: 'e\u0301', price: '0', paid: true, ticket: new Uint8Array([0]) })
  const delta = diff(ReceiptPatch, base, after)
  assert.deepEqual(delta, { title: 'e\u0301', price: '0.00', paid: true, ticket: new Uint8Array([0]), memo: null })
  const applied = ReceiptPatch.applyTo(base, delta)
  assert(sameValue(Receipt, applied, after))
  assert.equal(applied.opens, '09:00')
  assert.deepEqual(diff(ReceiptPatch, applied, after), {})
  after.ticket[0] = 42
  assert.equal(delta.ticket?.[0], 0)

  const updated = Receipt.create({ ...base, id: 'DCB5F442-705A-4EAA-9786-E18F08344ABA' })
  assert.throws(() => diff(ReceiptPatch, edited, updated), (error: unknown) => {
    assert(error instanceof ValidationError)
    assert.deepEqual(error.issues.map(({ path, code }) => [path, code]), [
      [['id'], 'patch.excluded'], [['memo'], 'patch.unset'],
    ])
    assert.match(formatIssue(error.issues[1]!, 'ja'), /省略/)
    return true
  })
  assert.throws(() => diff(ReceiptPatch, base, { ...base, ratio: NaN }), /type.number/)
  assert.throws(() => diff(ReceiptPatch, { ...base, seats: -1 }, base), /integer.minimum/)
  const model = object({ name: text().optional(), rows: array(Wallet), active: boolean().default(true) })
  const first = model.create({ name: '', rows: [{}] })
  const last = model.create({ name: '', rows: [{ balance: 5n }], active: false })
  const patch = model.partial()
  assert.deepEqual(patch.applyTo(first, diff(patch, first, last)), last)
  assert.throws(() => diff(patch, first, { rows: [], active: false }), /patch.unset/)
  assert.throws(() => Reflect.apply(diff, null, [model, first, last]), DefinitionError)
  const proto = object({ ['__proto__']: text(), toString: text().optional() })
  const old = proto.parse({ ['__proto__']: 'old' }), next = proto.create({ ['__proto__']: 'new', toString: '' })
  assert.deepEqual(diff(proto.partial(), old, next), next)
})

test('default declarations and imported IR reject invalid and lossy values before code generation', () => {
  for (const fail of [
    () => uint64().default(-1n), () => int64().default(1n << 63n),
    () => bigInteger().max(5n).default(6n), () => decimal(10, 2).default('0.001'),
    () => decimal(10, 2).min('0').default('-1.00'), () => instant().default('now'),
    () => Reflect.apply(int64().default, int64(), ['0']),
  ]) assert.throws(fail, DefinitionError)
  const { fields } = Wallet.rule
  const bad = (name: string, value: unknown) => () => parseIR({ version: 3, models: [{
    name: 'Bad', schema: { kind: 'object', fields: [{ ...fields.find(f => f.name === name), default: value }] },
  }] })
  for (const fail of [
    bad('balance', 0), bad('balance', '00'), bad('points', '-1'), bad('fee', '0'),
    bad('fee', '-0.01'), bad('cutoff', 'now'), bad('cutoff', '1970-01-01T00:00:00Z'),
    bad('serial', 1n),
  ]) assert.throws(fail, /default/i)
})

test('the checked model and JSON decoder use distinct input types and identical output', () => {
  const wire = json(Receipt)
  const raw = vectors.Receipt[0]!.input
  assert(raw.id)
  const model = wire.decode(raw)
  assert.equal(model.balance, -(2n ** 63n))
  assert.equal(model.sequence, 2n ** 64n - 1n)
  assert.equal(model.reference, 10n ** 38n + 7n)
  assert.equal(model.currency, 'usd')
  assert.equal(model.createdAt, '2028-02-29T23:00:00.123456789Z')
  assert.equal(model.price, '125.50')
  assert.equal(model.id, raw.id.toLowerCase())
  assert.deepEqual(model.ticket, Uint8Array.of(0, 255, 128))
  assert.deepEqual(wire.decoder['~standard'].validate(raw), Receipt['~standard'].validate(model))
  assert.deepEqual(wire.encode(model), vectors.Receipt[0]!.output)
  assert.deepEqual(wire.parse(wire.stringify(model)), model)
  assert.deepEqual(Receipt.validate(raw).map(i => i.code), ['type.bigint', 'type.bigint', 'type.bigint', 'type.bytes'])
  assert.throws(() => wire.parse('{'), /json.syntax/)
  const bad = wire.safeParse('{')
  assert(!bad.success)
  assert.equal(bad.error.issues[0]?.code, 'json.syntax')
  assert(!wire.safeEncode({ ...model, balance: 2n ** 63n }).success)
  assert.throws(() => wire.encode({ ...model, ratio: NaN }), /ratio.*type.number/)
  assert.throws(() => wire.encode({ ...model, balance: 2n ** 63n }), /balance.*int64.range/)
  const { currency: _, ...noCurrency } = model
  // @ts-expect-error encode accepts an output model, so a default-bearing field must be present
  assert.throws(() => wire.stringify(noCurrency), /currency.*required/)
  const changes = json(ReceiptPatch).decode({ paid: false, seats: 0, memo: null, price: '125.500', opens: '09:00:00' })
  const after = ReceiptPatch.applyTo(model, changes)
  assert.deepEqual(changedFields(Receipt, model, after), ['memo'])
  assert.equal(after.memo, null)
  assert.equal(after.price, '125.50')
  assert(!Object.hasOwn(model, 'memo'))
  assert.deepEqual(ReceiptPatch.applyTo(after, {}), after)
})

test('JSON vectors assert all errors and canonical spellings independently of generated code', () => {
  for (const schema of [ExactValues, ValueRange]) {
    const rows = schema === ExactValues ? vectors.ExactValues : vectors.ValueRange
    const codec = json(schema)
    for (const row of rows) {
      const result = codec.safeDecode(row.input)
      if (result.success) {
        assert(!('issues' in row), row.id)
        assert.deepEqual(codec.encode(result.data), 'output' in row ? row.output : row.input, row.id)
        assert.deepEqual(codec.parse(codec.stringify(result.data)), result.data)
      } else {
        assert('issues' in row, row.id)
        assert.deepEqual(result.error.issues.map(({ message: _, ...i }) => i), row.issues, row.id)
      }
    }
  }
})

test('binary64, safe integers, fixed ranges and arbitrary integers stay distinct', () => {
  const signed = int64(), unsigned = uint64()
  assert.equal(signed.parse(9223372036854775807n), 9223372036854775807n)
  assert.throws(() => signed.parse('0'), /type.bigint/)
  assert.throws(() => json(signed).decode(1), /type.text/)
  assert.throws(() => unsigned.parse(-1n), /uint64.range/)
  const total = 10n ** 500n + 1n
  assert.equal(json(bigInteger()).parse(JSON.stringify(String(total))), total)
  const bounded = bigInteger().min(-total).max(total)
  const [issue] = bounded.validate(-total - 1n)
  assert(issue && issue.exactLimit === String(-total) && issue.limit === undefined)
  assert.equal(formatIssue(issue, 'ja'), String(-total) + '以上で入力してください。')
  assert.throws(() => signed.min(2n ** 63n), DefinitionError)
  assert.throws(() => unsigned.min(-1n), DefinitionError)
  assert.throws(() => bigInteger().min(7n).max(0n), DefinitionError)
  assert.throws(() => int32().parse(2 ** 31), /integer.maximum/)
  assert.throws(() => uint32().parse(-1), /integer.minimum/)
  assert.throws(() => integer().parse(2 ** 53), /integer.unsafe/)
  assert.equal(toSafeNumber(9007199254740991n), Number.MAX_SAFE_INTEGER)
  assert.throws(() => toSafeNumber(-9007199254740992n), RangeError)
  for (const n of [NaN, Infinity, -Infinity]) assert.throws(() => json(number()).stringify(n), ValidationError)
  assert.equal(number().parse(-0), 0)
  assert(sameValue(number(), 1.0, 1))
  assert(!sameValue(number(), 0.1 + 0.2, 0.3))
  assert(!sameValue(number(), Number.MIN_VALUE, 0))
})

test('fixed-scale arithmetic and explicitly requested rounding never go through a double', () => {
  const amount = decimal(24, 2)
  assert.equal(amount.parse('-000.000'), '0.00')
  assert.equal(unscaled(amount.parse('9999999999999999999999.99')), 999999999999999999999999n)
  const cents = -(10n ** 23n + 1n)
  assert.equal(unscaled(fromUnscaled(cents, 24, 2)), cents)
  assert.throws(() => fromUnscaled(10n ** 24n, 24, 2), /decimal.precision/)
  assert.throws(() => amount.parse(0.5), /type.text/)
  assert.throws(() => amount.parse('1.234'), /decimal.scale/)
  assert.equal(roundDecimal('-999.995', 2, 'halfEven'), '-1000.00')
  assert.equal(roundDecimal('0.005', 2, 'halfEven'), '0.00')
  assert.equal(roundDecimal('0.00501', 2, 'halfEven'), '0.01')
  assert.equal(roundDecimal('-0.005', 2, 'halfAway'), '-0.01')
  assert.equal(roundDecimal('-0.009', 2, 'truncate'), '0.00')
  assert.equal(roundDecimal('2.500', 0, 'halfEven'), '2')
  assert.equal(roundDecimal('9007199254740993.5', 0, 'halfEven'), '9007199254740994')
  for (const [p, s] of [[0, 0], [1, -1], [2, 3], [2.2, 1], [1001, 2], [1, Infinity]] as const) {
    assert.throws(() => decimal(p, s), DefinitionError)
  }
  assert.equal(decimal(1000, 1000).parse('0.1').length, 1002)
})

test('explicit conversions match independent quotient, remainder and floor calculations', () => {
  for (const { id, wire, expected } of conversionMatrix()) assert.deepEqual(convert(wire), expected, id)
})

test('typed rounding checks the final declaration, including carry, precision and model bounds', () => {
  const Price = decimal(5, 2).min('0').max('12.50')
  assert.equal(roundDecimal('-0.005', Price, 'halfEven'), '0.00')
  assert.equal(roundDecimal('12.499', Price, 'halfAway'), '12.50')
  assert.equal(roundDecimal('0012.509', Price, 'truncate'), '12.50')
  assert.throws(() => roundDecimal('999.995', Price, 'halfEven'), /decimal.precision/)
  assert.throws(() => roundDecimal('12.505', Price, 'halfAway'), /decimal.maximum/)
  assert.throws(() => roundDecimal('-0.005', Price, 'halfAway'), /decimal.minimum/)
  assert.throws(() => roundDecimal('1e2', Price, 'truncate'), /decimal.syntax/)
  assert.throws(() => roundDecimal('1', Price, 'ceiling' as never), TypeError)
  assert.throws(() => roundDecimal('1', false as never, 'halfEven'), TypeError)
  assert.equal(Price.validate('12.499')[0]?.code, 'decimal.scale')
})

test('decimal bounds apply to exact coefficients, including high precision and negative limits', () => {
  const fee = decimal(24, 2).min('-00010').min('-20').max('9007199254740993.010').max('9007199254740994')
  assert.equal(fee.rule.minimum, '-10.00')
  assert.equal(fee.rule.maximum, '9007199254740993.01')
  assert.equal(fee.parse('-0010.00'), '-10.00')
  assert.equal(fee.parse('9007199254740993.01'), '9007199254740993.01')
  const [issue] = fee.validate('9007199254740993.02')
  assert(issue && issue.code === 'decimal.maximum' && issue.exactLimit === '9007199254740993.01')
  assert.equal(formatIssue(issue, 'ja'), '9007199254740993.01以下で入力してください。')
  assert.equal(fee.validate('-10.01')[0]?.code, 'decimal.minimum')
  assert.equal(fee.validate('-10.011')[0]?.code, 'decimal.scale')
  assert.equal(fee.validate('0.' + '0'.repeat(200_000) + '1')[0]?.code, 'decimal.scale')
  assert.equal(decimal(1, 1).min('-0.00').rule.minimum, '0.0')
  const tiny = '0.' + '0'.repeat(999) + '1'
  assert.equal(decimal(1000, 1000).min(tiny).validate('0')[0]?.exactLimit, tiny)
  for (const bound of ['1.123', '0e2', '1'.repeat(23), 0, NaN]) {
    assert.throws(() => Reflect.apply(fee.min, fee, [bound]), DefinitionError)
  }
  assert.throws(() => fee.max('-20'), DefinitionError)
  const schema = object({ fee })
  const contract = toIR({ Payment: schema })
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(contract))), contract)
  assert.throws(() => parseIR(JSON.parse(JSON.stringify(contract).replace('"-10.00"', '"-10"'))), /canonical/)
  const projected = json(fee)['~standard'].jsonSchema.output({ target: 'draft-2020-12' })
  assert.deepEqual(projected['x-mofu-type'], {
    kind: 'decimal', precision: 24, scale: 2, minimum: '-10.00', maximum: '9007199254740993.01',
  })
})

test('instant arithmetic retains sub-millisecond data before and after the epoch', () => {
  const min = -62135596800000000000n, max = 253402300799999999999n
  for (const ns of [min, min + 1n, -1_000_001n, -1_000_000n, -1n, 0n, 1n, 100n, 1_000_001n, max - 1n, max]) {
    const when = fromEpochNanoseconds(ns)
    assert.equal(epochNanoseconds(when), ns)
    if (ns % 1_000_000n) assert.throws(() => toDate(when), /lose precision/)
    else assert.equal(fromDate(toDate(when)), when)
  }
  assert.throws(() => fromEpochNanoseconds(min - 1n), RangeError)
  assert.throws(() => fromEpochNanoseconds(max + 1n), RangeError)
  assert.equal(toDate(fromEpochNanoseconds(-1n), { precision: 'floor' }).getTime(), -1)
  assert.equal(fromEpochNanoseconds(-1n), '1969-12-31T23:59:59.999999999Z')
  assert(sameValue(instant(), '2024-02-29T23:00:00Z', '2024-03-01T08:00:00.000+09:00'))
})

test('the binary boundary copies mutable buffers and uses strict reversible base64', () => {
  const data = Buffer.from('a')
  const checked = bytes().length(1).parse(data)
  data[0] = 98
  assert.deepEqual(checked, Uint8Array.of(97))
  const codec = json(bytes())
  for (let length = 0; length < 260; length++) {
    const input = Uint8Array.from({ length }, (_, i) => (i * 67 + length) & 255)
    assert.equal(codec.encode(input), Buffer.from(input).toString('base64'))
    assert.deepEqual(codec.decode(codec.encode(input)), input)
  }
  assert.throws(() => bytes().min(5).max(2), DefinitionError)
  assert.throws(() => bytes().length(-1), DefinitionError)
})

test('portable equality and scalar order use types, key presence, list order and UTF-8', () => {
  assert.equal(compareValues(decimal(6, 2), '-10', '-9.99'), -1)
  assert.equal(compareValues(decimal(6, 2), '2', '10.1'), -1)
  assert.equal(compareValues(bigInteger(), -9n, -11n), 1)
  assert.equal(compareValues(integer().nullable(), null, 0), -1)
  assert.equal(compareValues(boolean(), false, true), -1)
  assert.equal(compareValues(bytes(), Uint8Array.of(255), Uint8Array.of(255, 0)), -1)
  assert.equal(compareValues(text(), '\u{10000}', '\uE000'), 1)
  assert(!sameValue(text(), 'é', 'e\u0301'))
  assert(sameValue(dateTime(), '2000-01-01T00:00:00Z', '2000-01-01T00:00:00.000Z'))
  const key = 'DCB5F442-705A-4EAA-9786-E18F08344AB9'
  assert.equal(uuid().parse(key), key)
  assert(sameValue(uuid(), key, key.toLowerCase()))
  const period = object({ time: time(), free: boolean().default(false), note: text().optional().nullable() })
  const event = variant('type', { meeting: period, away: object({}) })
  const a = { type: 'meeting', time: '09:00' } as const
  const b = { type: 'meeting', time: '09:00:00', free: false } as const
  const c = { type: 'away' } as const
  assert(sameValue(event, a, b))
  assert(!sameValue(event, a, { ...b, note: null }))
  assert(!sameValue(event, { ...a, note: '' }, { ...b, note: null }))
  assert(!sameValue(array(event), [a, c], [c, a]))
  assert(sameValue(array(event), [a, c], [b, c]))
  assert.throws(() => compareValues(array(event), [], []), DefinitionError)
  assert.throws(() => sameValue(time(), '09:00', '9:00'), ValidationError)
})

test('IR v3 fully describes storage-neutral types and preserves integer limits as text', () => {
  const ir = toIR({ ExactValues, ValueRange, Receipt, ReceiptPatch })
  assert.equal(ir.version, 3)
  const raw = JSON.stringify(ir)
  assert.match(raw, /"maximum":"18446744073709551614"/)
  assert.deepEqual(JSON.parse(raw), ir)
  assert.deepEqual(parseIR(JSON.parse(raw)), ir)
  assert.throws(() => parseIR({ ...ir, version: 2 }), /version 3/)
  const field = (value: unknown) => parseIR({ version: 3, models: [
    { name: 'X', schema: { kind: 'object', fields: [{ name: 'v', value, optional: false }] } },
  ] })
  for (const value of [
    { kind: 'decimal', scale: 2 }, { kind: 'decimal', precision: 1, scale: 2 },
    { kind: 'instant', zone: 'local' }, { kind: 'bytes', minLength: -1 },
    { kind: 'int64', minimum: 0 }, { kind: 'uint64', minimum: '-1' }, { kind: 'bigInteger', maximum: '01' },
  ]) assert.throws(() => field(value), DefinitionError)
})

test('form edits keep exact values and detach buffers from the saved object', () => {
  const receipt = json(Receipt).decode({ ...vectors.Receipt[0]!.input, ratio: 0 })
  const form = ReceiptForm.from(receipt)
  assert.equal(form.balance, '-9223372036854775808')
  assert.equal(form.sequence, '18446744073709551615')
  assert.equal(form.price, '125.50')
  form.ticket[0] = 87
  assert.equal(receipt.ticket[0], 0)
  form.price = '125.555'
  assert.deepEqual(ReceiptForm.fields.price.validate(form.price).map(i => [i.path, i.code, i.limit]),
    [[['price'], 'decimal.scale', 2]])
  assert.throws(() => ReceiptForm.parse(form), /price.*decimal.scale/)
  form.price = '125.500'
  form.createdAt = '2028-02-29T23:00:00.123456789Z'
  form.opens = '09:00:00'
  form.balance = '-0009223372036854775808'
  form.ratio = '-0'
  const saved = ReceiptForm.parse(form)
  assert.deepEqual(changedFields(Receipt, receipt, saved), ['ticket'])
  assert.equal(ReceiptForm.fields.sequence.parse('-000'), 0n)
  assert.throws(() => json(uint64()).decode('-000'), /integer.syntax/)
})

test('local codecs remain bidirectional and reject lossy round trips in either direction', () => {
  const local = codec(instant(), {
    decode: toDate,
    encode: fromDate,
    equals: (a, b) => a.getTime() === b.getTime(),
  })
  const date = local.decode('1969-12-31T23:59:59.999Z')
  assert.equal(date.getTime(), -1)
  assert.equal(local.encode(date), '1969-12-31T23:59:59.999000000Z')
  assert.equal(local.validate('1970-01-01T00:00:00.000000001Z')[0]?.code, 'codec.decode')
  assert.equal(local.validate(false)[0]?.code, 'type.text')
  assert.equal(local.safeEncode(new Date(NaN)).success, false)
  assert.throws(() => local.encode(new Date(NaN)), /codec.encode/)
  assert.throws(() => toIR({ Local: local }), /codec/)
  const unsafe = codec(int64(), {
    decode: value => Number(value),
    encode: value => BigInt(Math.trunc(value)),
  })
  assert.equal(unsafe.decode(1n), 1)
  assert.throws(() => unsafe.decode(9007199254740993n), /codec.lossy/)
  assert.throws(() => unsafe.encode(0.5), /codec.lossy/)
  assert.throws(() => unsafe.encode(2 ** 63), /int64.range/)
  const mutate = codec(object({ n: integer() }), {
    decode: value => { value.n++; return value.n },
    encode: n => ({ n }),
  })
  assert.throws(() => mutate.parse({ n: 1 }), /codec.lossy/)
  const normalized = codec(time(), {
    decode: t => t.length === 5 ? t + ':00' : t,
    encode: t => t,
  })
  assert.equal(normalized.parse('09:00'), '09:00:00')
  assert.deepEqual(normalized['~standard'].validate('09:00'), { value: '09:00:00' })
})

test('Standard JSON Schema describes exactly the selected side of the JSON boundary', () => {
  for (const target of ['draft-07', 'draft-2020-12']) {
    assert(!('jsonSchema' in Receipt['~standard']))
    const codec = json(Receipt)
    const wire = codec['~standard'].jsonSchema
    assert.equal(wire, codec.schema)
    assert.deepEqual(codec.schema.input(), wire.input({ target: 'draft-2020-12' }))
    assert.deepEqual(json(array(bytes())).schema.output().type, 'array')
    const input = wire.input({ target })
    const output = wire.output({ target })
    assert(!String(input.required).includes('currency'))
    assert(String(output.required).includes('currency'))
    assert.deepEqual(JSON.parse(JSON.stringify(output)), output)
    assert.deepEqual(json(int64())['~standard'].jsonSchema.output({ target })['x-mofu-type'], { kind: 'int64' })
  }
})

test('a reusable comparator sorts typed models with absent keys before null and preserves ties', () => {
  const Product = object({
    label: text().nullable().optional(), price: decimal(6, 2), slot: time().brand('Slot'),
  })
  const list = [
    Product.parse({ label: '𐀀', price: '10', slot: '09:00' }),
    Product.parse({ label: '\uE000', price: '9.9', slot: '09:00:00' }),
    Product.parse({ label: null, price: '-10', slot: '08:00' }),
    Product.parse({ price: '-9', slot: '09:00:01' }),
  ]
  assert.deepEqual(list.toSorted(orderBy(Product, 'label')), list.toReversed())
  assert.deepEqual(list.toSorted(orderBy(Product, 'price')), [list[2], list[3], list[1], list[0]])
  assert.deepEqual(list.toSorted(orderBy(Product, 'slot')), [list[2], list[0], list[1], list[3]])
  assert.throws(() => orderBy(Product, 'missing' as never), DefinitionError)
  assert.throws(() => orderBy(object({ list: array(Product) }), 'list' as never), DefinitionError)
})
