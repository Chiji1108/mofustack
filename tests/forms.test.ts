import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { StandardSchemaV1 } from '@standard-schema/spec'
import { form } from '@mofustack/forms'
import { array, boolean, bytes, decimal, DefinitionError, emoji, integer, json, object, text, time, type Issue } from '@mofustack/schema'
import { textInput } from '@mofustack/schema/input'
import { toIR } from '@mofustack/schema/ir'
import { Event, EventForm } from '../examples/workshop/mofu.forms.ts'
import * as standalone from '../examples/receipt/mofu.schema.ts'
import * as withForms from '../examples/receipt/mofu.forms.ts'
import vectors from './values/vectors.json' with { type: 'json' }

const event = Event.parse({
  title: 'Print', email: 'host@example.org', capacity: 12,
  startsOn: '2028-02-29', endsOn: '2028-03-02',
})

test('Schema can run and emit models alone. Forms uses the same optional text input contract as a CLI', () => {
  const pkg = (name: string) => JSON.parse(readFileSync('packages/' + name + '/package.json', 'utf8'))
  assert.deepEqual(pkg('forms').dependencies, { '@mofustack/schema': pkg('schema').version })
  assert(!pkg('schema').dependencies && !pkg('schema').peerDependencies)
  assert(!('form' in Event))
  assert.deepEqual(toIR(standalone).inputs, [])
  const ir = toIR(withForms)
  assert.deepEqual(ir.models, toIR(standalone).models)
  const controls = ['seats', 'balance', 'sequence', 'reference', 'price', 'ratio', 'createdAt']
  assert.deepEqual(ir.inputs, [{ name: 'ReceiptForm', model: 'Receipt', textFields: controls }])
  const Command = textInput(Event, 'capacity')
  const raw = { ...event, capacity: '0012' }
  assert.deepEqual(Command.parse(raw), event)
  assert.deepEqual(Command['~standard'].validate(raw), EventForm['~standard'].validate(raw))
  assert.deepEqual(toIR({ Event, EventForm: Command }), toIR({ Event, EventForm }))
  assert.throws(() => Reflect.apply(textInput, null, [Event]), DefinitionError)
  assert.throws(() => form(Event, 'capacity', 'capacity'), DefinitionError)
  assert.throws(() => Reflect.apply(form, null, [Event, 'missing']), DefinitionError)
  assert.throws(() => Reflect.apply(form, null, [integer()]), DefinitionError)
  const parser: StandardSchemaV1<StandardSchemaV1.InferInput<typeof EventForm>, Event> = EventForm
  assert.deepEqual(parser['~standard'].validate(raw), { value: event })
})

test('editors keep invalid input, touched fields and cross-field feedback separate from saved values', () => {
  const initial = EventForm.edit(event)
  assert.equal(initial.status, 'idle')
  assert.equal(initial.isDirty, false)
  assert.deepEqual(initial.changedFields, [])
  const draft = initial.set('capacity', '-').set('endsOn', '2028-01-01')
  assert(draft.isDirty && !draft.isValid)
  assert.equal(draft.status, 'editing')
  assert.equal(draft.field('capacity').value, '-')
  assert.equal(draft.field('capacity').error, undefined)
  assert.equal(draft.field('capacity').issues[0]?.code, 'type.integer')
  assert.deepEqual(draft.issues, EventForm.validate(draft.draft))
  assert.equal(draft.changedFields, undefined)
  assert.equal(draft.result.success, false)
  const touched = draft.touch('endsOn')
  assert.equal(touched.field('endsOn').error?.code, 'compare.gte')
  assert.equal(touched.field('capacity').error, undefined)
  const rejected = touched.commit()
  assert.equal(rejected.status, 'invalid')
  assert.equal(rejected.field('capacity').error?.code, 'type.integer')
  assert.deepEqual(rejected.saved, event)
  assert.deepEqual(rejected.draft, draft.draft)
  const revised = rejected.set('capacity', '0032').set('endsOn', event.endsOn)
  assert.deepEqual(revised.changedFields, ['capacity'])
  assert.deepEqual(revised.result, { success: true, data: { ...event, capacity: 32 } })
  assert.deepEqual(revised.saved, event)
  const saved = revised.commit()
  assert.equal(saved.status, 'saved')
  assert.equal(saved.saved?.capacity, 32)
  assert.equal(saved.draft.capacity, '32')
  assert(!saved.isDirty && !saved.field('capacity').isTouched)
  assert.deepEqual(saved.set('capacity', '-').reset().draft, saved.draft)
  assert.equal(initial.draft.capacity, '12')
  assert.throws(() => Reflect.apply(initial.field, initial, ['unknown']), DefinitionError)
  assert.throws(() => Reflect.apply(initial.unset, initial, ['capacity']), DefinitionError)
  assert.throws(() => initial.update(async () => {}), /synchronous/)
})

test('new forms distinguish omission, blank controls, defaults, null, false, zero and an empty string', () => {
  const Model = object({
    name: text(), count: integer().optional(), fee: decimal(10, 2).nullable(),
    enabled: boolean().default(false), weight: integer().default(2),
    limit: integer().nullable().optional(), memo: text().nullable().optional(),
  })
  const Entry = form(Model)
  assert.deepEqual(Entry.textFields, ['count', 'fee'])
  const initial = Entry.create({ name: '', fee: '' })
  assert.equal(initial.saved, undefined)
  assert.deepEqual(initial.draft, { name: '', fee: '', count: '' })
  assert.deepEqual(initial.changedFields, ['name', 'fee', 'enabled', 'weight'])
  assert.deepEqual(initial.result, { success: true, data: { name: '', fee: null, enabled: false, weight: 2 } })
  const ready = initial.set('count', '0').set('memo', '').set('limit', null).set('weight', 0).commit()
  assert.deepEqual(ready.saved, { name: '', count: 0, memo: '', fee: null, limit: null, enabled: false, weight: 0 })
  const cleared = ready.set('count', '').unset('limit').set('memo', null).unset('weight')
  assert.deepEqual(cleared.changedFields, ['count', 'weight', 'limit', 'memo'])
  assert.deepEqual(cleared.commit().saved, { name: '', memo: null, fee: null, enabled: false, weight: 2 })
  assert.deepEqual(cleared.unset('memo').commit().saved, { name: '', fee: null, enabled: false, weight: 2 })
  assert.deepEqual(cleared.reset().saved, ready.saved)
  const Badges = object({ label: text().nonempty(), icon: emoji() })
  const BadgeForm = form(Badges)
  assert.deepEqual(toIR({ Badges, BadgeForm }).inputs, [{ name: 'BadgeForm', model: 'Badges', textFields: [] }])
  const badge = BadgeForm.create({ label: '', icon: '🐾🐾' })
  assert.equal(badge.commit().field('icon').error?.code, 'format.emoji')
  assert.deepEqual(badge.set('icon', '👨‍👩‍👧‍👦').set('label', 'Family').commit().saved,
    { label: 'Family', icon: '👨‍👩‍👧‍👦' })
})

test('absent optional keys are never read from the object prototype', () => {
  const Details = object({
    ['__proto__']: integer().optional(),
    constructor: integer().optional(),
    toString: text().optional(),
  })
  const Entry = form(Details)
  const start = Entry.edit(Details.parse({}))
  assert.deepEqual(start.draft, { ['__proto__']: '', constructor: '' })
  assert.equal(start.field('toString').value, undefined)
  assert.deepEqual(start.changedFields, [])
  assert.equal(start.isValid, true)
  const next = start.set('__proto__', '2').set('constructor', '0').set('toString', 'ok').commit()
  assert.deepEqual(next.saved, { ['__proto__']: 2, constructor: 0, toString: 'ok' })
  assert.deepEqual(next.unset('toString').commit().saved, { ['__proto__']: 2, constructor: 0 })
})

test('user-visible edits and semantic changes are intentionally independent', () => {
  const { Receipt, ReceiptForm } = withForms
  const item = json(Receipt).decode(vectors.Receipt[0]!.input)
  const raw = ReceiptForm.edit(item)
    .set('reference', '00' + item.reference)
    .set('balance', '-0' + String(-item.balance))
    .set('createdAt', '2028-03-01T08:00:00.123456789+09:00')
    .set('opens', '09:00:00').set('price', '00125.500')
  assert(raw.isDirty && raw.field('price').isDirty)
  assert.deepEqual(raw.changedFields, [])
  assert.deepEqual(raw.result, { success: true, data: { ...item, opens: '09:00:00' } })
  const exact = raw.set('price', '125.501')
  assert.equal(exact.commit().field('price').error?.code, 'decimal.scale')
  assert.deepEqual(exact.saved, item)
  assert.deepEqual(raw.set('memo', null).changedFields, ['memo'])
  assert.equal(raw.commit().draft.price, '125.50')
  const names = form(object({ label: text(), opens: time() }))
  const renamed = names.edit({ label: 'é', opens: '09:00' }).set('label', 'e\u0301').set('opens', '09:00:00')
  assert.deepEqual(renamed.changedFields, ['label'])
})

test('nested edits, bytes and returned snapshots cannot silently mutate other revisions', () => {
  const Book = object({ rows: array(object({ title: text().nonempty(), data: bytes() })) })
  const source = { rows: [{ title: 'First', data: Uint8Array.of(1) }] }
  const initial = form(Book).edit(source)
  source.rows[0]!.data[0] = 99
  const revision = initial.update(d => {
    d.rows[0]!.data[0] = 2
    d.rows[0]!.title = ''
  })
  assert.equal(initial.draft.rows[0]!.data[0], 1)
  assert.equal(revision.saved?.rows[0]!.title, 'First')
  assert.deepEqual(revision.field('rows').issues[0]?.path, ['rows', 0, 'title'])
  assert.equal(Reflect.set(revision.issues[0]!.path, 0, 'hijack'), false)
  const fixed = revision.update(d => { d.rows[0]!.title = 'Second' })
  const result = fixed.result
  assert(result.success)
  for (const row of [result.data.rows, fixed.saved!.rows, fixed.draft.rows, fixed.field('rows').value]) {
    row[0]!.title = 'Changed'
    row[0]!.data[0] = 101
  }
  assert.deepEqual(fixed.changedFields, ['rows'])
  const saved = fixed.commit()
  assert.deepEqual(saved.saved, { rows: [{ title: 'Second', data: Uint8Array.of(2) }] })
  const fromBuffer = [{ title: 'Third', data: Buffer.from([1]) }]
  const later = saved.set('rows', fromBuffer)
  fromBuffer[0]!.data[0] = 77
  assert.equal(later.commit().saved!.rows[0]!.data[0], 1)
  assert.deepEqual(saved.saved, { rows: [{ title: 'Second', data: Uint8Array.of(2) }] })
})

test('an async save normalizes submitted controls while preserving newer edits and omissions', async () => {
  const Entry = form(object({ label: text(), count: integer(), fee: decimal(6, 2), note: text().optional() }))
  const submitted = Entry.create({ label: 'A', count: '0007', fee: '01.2', note: 'keep' })
  const promise = Promise.resolve(submitted)
  const pending = submitted.set('count', '-').touch('count').unset('note')
  const accepted = pending.commit(await promise)
  assert.equal(accepted.status, 'editing')
  assert.deepEqual(accepted.saved, { label: 'A', count: 7, fee: '1.20', note: 'keep' })
  assert.deepEqual(accepted.draft, { label: 'A', count: '-', fee: '1.20' })
  assert.equal(accepted.field('count').error?.code, 'type.integer')
  assert(accepted.isDirty && !accepted.isValid)
  assert.deepEqual(accepted.set('count', '07').changedFields, ['note'])
  const restored = accepted.reset()
  assert.deepEqual(restored.draft, { label: 'A', count: '7', fee: '1.20', note: 'keep' })
  assert.equal(restored.commit(submitted), restored)
  assert.equal(accepted.commit(submitted), accepted)
  assert.equal(restored.report([Entry.fields.label.issue('app.taken', 'Used')], pending), restored)
  const cancelled = pending.reset()
  assert.equal(cancelled.commit(submitted), cancelled)
})

test('a rejection belongs to the submitted revision and cannot be accepted by a stale callback', () => {
  const submitted = EventForm.edit(event).set('title', 'Updated')
  const issues: Issue[] = [EventForm.fields.title.issue('app.taken', 'Already in use')]
  const rejected = submitted.touch('title').report(issues, submitted)
  issues.pop()
  assert.equal(rejected.field('title').error?.code, 'app.taken')
  assert.equal(rejected.result.success, false)
  assert.equal(rejected.commit(submitted), rejected)
  assert.deepEqual(rejected.commit().saved, event)
  const revised = rejected.set('title', 'Revised')
  assert(revised.isValid && revised.isDirty)
  assert.equal(revised.commit(submitted), revised)
  assert.equal(revised.report(rejected.issues, submitted), revised)
  const committed = revised.commit()
  assert.equal(committed.saved?.title, 'Revised')
  assert.equal(committed.report(rejected.issues, submitted), committed)
})
