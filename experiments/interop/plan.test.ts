import assert from 'node:assert/strict'
import { test } from 'node:test'
import { array, bigInteger, hostname, object, text, ulid, variant } from '@mofustack/schema'
import { toIR } from '@mofustack/schema/ir'
import { Receipt, ReceiptId, ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'
import { v2 } from './v2.ts'
import { plan, checkEvolution } from './plan.ts'
import tags from './tags.json' with { type: 'json' }

const ir = toIR({ Receipt, ReceiptId, ReceiptPatch })
const current = plan(ir, tags)

test('permanent numbers and generated SQL survive field order changes', () => {
  const models = ir.models.map(m => m.schema.kind !== 'object' ? m :
    { ...m, schema: { ...m.schema, fields: m.schema.fields.toReversed() } })
  assert.deepEqual(plan({ ...ir, models }, tags), current)
  for (const n of [0, -1, 0.1, 2, 17, 19000, 19999, 536870912]) {
    assert.throws(() => plan(ir, { ...tags, fields: { ...tags.fields, id: n } }), /Duplicate|Illegal/)
  }
  const { memoNull: _, ...fields } = tags.fields
  assert.throws(() => plan(ir, { ...tags, fields }), /Missing permanent tag for Receipt.memoNull/)
  assert.throws(() => plan(ir, { ...tags, fields: { ...fields, memoNull: 16, removed: 18 } }), /Retire/)
})

test('text order uses the same ASCII aliases as the domain comparator', () => {
  const Receipt = object({ id: ReceiptId, server: hostname(), stamp: ulid(), note: text() })
  const model = toIR({ ReceiptId, Receipt, ReceiptPatch: Receipt.omit('id').partial() })
  const schema = plan(model, { version: 1, fields: { id: 1, server: 2, stamp: 3, note: 4 }, retired: {} })
  assert.deepEqual([...schema.orderBy], [
    ['id', 'lower("id")'], ['server', 'lower("server")'], ['stamp', 'upper("stamp")'], ['note', '"note"'],
  ])
})

test('standalone schemas can exceed the lab adapter capabilities with field-specific diagnostics', () => {
  for (const child of [array(bigInteger()), object({ title: text() }), variant('kind', { a: object({}), b: object({}) })]) {
    const Receipt = object({ id: ReceiptId, child })
    const ir = toIR({ ReceiptId, Receipt, ReceiptPatch: Receipt.partial() })
    assert.throws(() => plan(ir, tags), /Receipt.child has no lossless scalar adapter/)
  }
})

test('contract changes require new versions, permanent reservations and migration of incompatible fields', () => {
  const old = current.contract
  const newer = { ...old, version: 2 }
  const checks = [{ field: 'seats', op: '>' as const, other: 'balance' }]
  assert.throws(() => checkEvolution(old, { ...newer, checks }), /model checks/)
  const id = old.fields.find(f => f.name === 'id')!
  const others = old.fields.filter(f => f !== id)
  assert.throws(() => checkEvolution(old, { ...old, fields: others }), /Bump/)
  assert.throws(() => checkEvolution(old, { ...newer, retired: {} }), /retired/)
  assert.throws(() => checkEvolution(old, { ...newer, fields: others }), /Reserve/)
  assert.throws(() => checkEvolution(old, { ...newer, fields: [...others, { ...id, tag: 58 }] }), /new tag/)
  checkEvolution(old, { ...newer, fields: others, retired: { ...old.retired, id: id.tag } })
  const added = { ...id, name: 'extra', tag: 18 }
  assert.throws(() => checkEvolution(old, { ...newer, fields: [...old.fields, added] }), /backfill/)
  // Defaults apply at initial input only. A restored row still needs a value.
  const currency = old.fields.find(f => f.name === 'currency')!
  const defaulted = { ...currency, name: 'alternateCurrency', tag: 18 }
  assert.throws(() => checkEvolution(old, { ...newer, fields: [...old.fields, defaulted] }), /backfill/)
  checkEvolution(old, { ...newer, fields: [...old.fields, { ...added, absent: true }] })
})

test('v2 is additive and pins Unicode, qualification and the two tags for a nullable reaction', () => {
  checkEvolution(current.contract, v2.contract)
  const { version, fields, retired, checks } = v2.contract
  checkEvolution(v2.contract, { retired, checks, fields, version }) // Object key order is irrelevant.
  const reaction = fields.find(f => f.name === 'reaction')!
  assert.equal(reaction.tag, 18)
  assert.equal(reaction.nullTag, 19)
  assert.equal(reaction.rule.kind, 'emoji')
  const archived = JSON.parse(JSON.stringify(v2.contract).replace('"version":"18.0"', '"version":"17.0"'))
  assert.throws(() => checkEvolution(archived, { ...v2.contract, version: 3 }), /Receipt.reaction changed/)
  for (const changed of [
    { ...reaction, nullTag: 21 },
    { ...reaction, rule: { ...reaction.rule, allowUnqualified: true } },
  ]) {
    assert.throws(() => checkEvolution(v2.contract, {
      ...v2.contract, version: 3, fields: fields.map(f => f === reaction ? changed : f),
    }), /Receipt.reaction changed/)
  }
})
