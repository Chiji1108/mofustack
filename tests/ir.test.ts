import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enumOf, integer, object, text, variant, uuid } from '@mofustack/schema'
import { textInput } from '@mofustack/schema/input'
import { parseIR, toIR } from '@mofustack/schema/ir'

const schema = (name: string, fields: unknown[], options = {}) =>
  ({ name, schema: { kind: 'object', fields, ...options } })
const field = (name: string, value: unknown, options = {}) => ({ name, value, optional: false, ...options })
const ref = (name: string) => ({ kind: 'ref', name })
const textValue = { kind: 'text' }
const count = { kind: 'integer', minimum: 0 }
const check = (models: unknown[], inputs: unknown[] = []) => parseIR({ version: 3, models, inputs })

test('IR resolves forward declarations and checks cycles across array and variant edges', () => {
  const place = schema('Place', [field('name', textValue)])
  const venue = {
    name: 'Venue',
    schema: { kind: 'variant', tag: 'kind', cases: [
      { name: 'local', value: ref('Place') },
      { name: 'remote', value: ref('Place') },
    ] },
  }
  const forward = check([venue, place])
  assert.deepEqual(forward, check([place, venue]))
  assert.throws(() => check([venue]), /Venue.local.*Unknown reference/)
  assert.throws(() => check([venue, schema('Place', [field('kind', textValue)])]), /without a "kind"/)
  assert.throws(() => check([venue, schema('Place', [field('sites', { kind: 'array', items: ref('Venue') })])]),
    /Cyclic.*Place.*Venue.*Place/)
  assert.throws(() => check([venue, { name: 'Place', schema: { kind: 'enum', values: ['park'] } }]), /object/)
  assert.throws(() => check([schema('Loop', [field('itself', { ...ref('Loop'), nullable: true })])]), /Cyclic/)
})

test('IR checks operators, text control fields, and patch compatibility before generating code', () => {
  const fields = [field('a', count), field('b', count), field('label', textValue)]
  const order = { field: 'a', op: '<=', other: 'b' }
  const sample = (op: unknown) => schema('Sample', fields, { checks: [op] })
  const base = sample(order)
  assert.throws(() => check([sample({ ...order, op: 'matches' })]), /Unsupported value/)
  assert.throws(() => check([sample({ ...order, other: 'label' })]), /compatible/)
  assert.throws(() => check([sample({ ...order, when: 'always' })]), /when/)
  const form = { name: 'Editor', model: 'Sample', textFields: ['a'] }
  assert.throws(() => check([base], [{ ...form, model: 'Absent' }]), /refer to an object/)
  assert.throws(() => check([base], [{ ...form, name: 'Sample' }]), /Duplicate/)
  for (const names of [['missing'], ['label'], ['a', 'a']]) {
    assert.throws(() => check([base], [{ ...form, textFields: names }]), /numeric keys|integer or number/)
  }
  const optional = fields.map(f => ({ ...f, optional: true }))
  const patch = { ...schema('Update', optional, { checks: [order] }), patchOf: 'Sample' }
  check([patch, base], [form])
  assert.throws(() => check([{ ...patch, patchOf: 'Missing' }, base]), /patchOf/)
  assert.throws(() => check([{ ...patch, schema: { ...patch.schema, checks: [] } }, base]), /patchOf/)
  assert.throws(() => check([{ ...patch, name: 'Again', patchOf: 'Update' }, patch, base]), /patchOf/)
  for (const invalid of [fields, optional.toReversed(), [field('a', count, { optional: true, default: 0 })],
    [field('a', textValue, { optional: true })], [field('c', count, { optional: true })]]) {
    assert.throws(() => check([{ ...patch, schema: { ...patch.schema, fields: invalid } }, base]), /patchOf|different fields/)
  }
})

test('IR validates branded declarations and enum defaults, including forward references', () => {
  const AccountId = uuid().brand('AccountId')
  const Role = enumOf('reader', 'owner')
  const Account = object({ id: AccountId, role: Role.default('reader') })
  const ir = toIR({ Account, Role, AccountId })
  assert.deepEqual(ir, parseIR(JSON.parse(JSON.stringify(ir))))
  const role = (name: string) => schema('Row', [field('role', ref(name), { optional: true, default: 'invalid' })])
  assert.throws(() => check([role('Role'), ...ir.models]), /invalid default/)
  assert.throws(() => check([role('AccountId'), ...ir.models]), /enum references/)
  assert.throws(() => toIR({ Account, AccountId, Other: object({ id: text().brand('AccountId') }) }), /Conflicting/)
  assert.throws(() => toIR({ Account, AccountId: object({ count: integer() }) }), /Conflicting/)
  assert.throws(() => toIR({ Editor: textInput(object({ capacity: integer() }), 'capacity') }), /Export the input/)
  assert.throws(() => Reflect.apply(variant, null, ['kind', { a: Account, b: Account }, {}]), /two arguments/)
})
