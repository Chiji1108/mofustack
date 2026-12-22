import assert from 'node:assert/strict'
import { test } from 'node:test'
import { form } from '@mofustack/forms'
import { FormApi } from '@tanstack/form-core'
import { array, date, email, formatIssue, integer, number, object, text, time } from '@mofustack/schema'
import { parseIR, toIR } from '@mofustack/schema/ir'
import * as app from '../examples/workshop/mofu.forms.ts'

const { Event, EventForm, Workshop, WorkshopPatch, Member, MemberId, Invitation, Venue } = app
const values = {
  title: 'Woodblock printing', email: 'host@example.org', capacity: 12,
  startsOn: '2028-02-29', endsOn: '2028-03-02',
}

test('editable input, per-field feedback and save share constraints without coercing domain inputs', () => {
  const event = Event.parse(values)
  const draft = EventForm.from(event)
  assert.deepEqual(draft, { ...values, capacity: '12' })
  assert.deepEqual(EventForm.parse(draft), event)
  assert.throws(() => Event.parse(draft), /type.integer/)
  assert.throws(() => EventForm.parse(event), /type.text/)
  assert.deepEqual(Event.fields.title.validate(''), Event.validate({ ...event, title: '' }))
  assert.deepEqual(Event.fields.capacity.validate(0), EventForm.fields.capacity.validate('0'))
  for (const [raw, code] of [
    ['', 'required'], ['-', 'type.integer'], [' 1', 'type.integer'], ['1.0', 'type.integer'],
    ['1e1', 'type.integer'], ['-1', 'integer.minimum'], ['201', 'integer.maximum'],
    ['９', 'type.integer'], ['1\n', 'type.integer'], ['9007199254740992', 'integer.unsafe'],
  ]) {
    assert.equal(EventForm.fields.capacity.validate(raw)[0]?.code, code, raw)
  }
  draft.capacity = '-'
  draft.email = 'bad'
  draft.endsOn = '2028-02-01'
  const issues = EventForm.validate(draft)
  assert.deepEqual(issues.map(i => [i.path, i.code]), [
    [['email'], 'format.email'], [['capacity'], 'type.integer'], [['endsOn'], 'compare.gte'],
  ])
  assert.deepEqual(EventForm.fields.endsOn.issuesIn(issues), [issues[2]])
  assert.equal(formatIssue(issues[0]!, 'ja'), 'メールアドレスを入力してください。')
  assert.equal(formatIssue(issues[1]!, { 'type.integer': 'Enter a seat count' }), 'Enter a seat count')
  assert.deepEqual(EventForm.parse({ ...draft, capacity: '0012', email: values.email, endsOn: values.endsOn }), values)
  assert.deepEqual(EventForm.validate({ ...draft, endsOn: 'x' }).map(i => i.code), ['format.email', 'type.integer', 'format.date'])
})

test('TanStack Form keeps raw input and maps field and comparison errors until typed save', () => {
  const form = new FormApi({
    defaultValues: EventForm.from(values),
    validators: { onChange: EventForm },
  })
  const unmount = form.mount()
  try {
    form.setFieldValue('capacity', '-')
    form.setFieldValue('endsOn', '2028-02-28')
    const errors = form.parseValuesWithSchema(EventForm)
    assert.deepEqual(errors?.fields.capacity?.[0]?.path, ['capacity'])
    assert.deepEqual(errors?.fields.endsOn?.[0]?.path, ['endsOn'])
    assert.equal(form.state.values.capacity, '-')

    form.setFieldValue('capacity', '0032')
    form.setFieldValue('endsOn', values.endsOn)
    assert.equal(form.parseValuesWithSchema(EventForm), undefined)
    const saved: app.Event = EventForm.parse(form.state.values)
    assert.equal(saved.capacity, 32)
    assert.equal(form.state.values.capacity, '0032')
  } finally {
    unmount()
  }
})

test('blank numeric text follows explicit presence rules and edits never mutate the saved object', () => {
  const Limits = object({
    low: integer().min(0).optional(), high: integer().nullable(),
    people: array(object({ name: text() })),
  })
  const Form = form(Limits, 'low', 'high')
  const saved = Limits.parse({ high: null, people: [{ name: 'Ada' }] })
  const draft = Form.from(saved)
  assert.deepEqual(draft, { low: '', high: '', people: saved.people })
  assert.deepEqual(Form.parse(draft), saved)
  assert.deepEqual(Form.parse({ high: '', people: [] }), { high: null, people: [] })
  assert.equal(Form.fields.low.parse(''), undefined)
  assert.equal(Form.fields.high.parse(''), null)
  assert.throws(() => Form.fields.high.parse(null), /not_nullable/)
  assert.throws(() => Form.fields.low.parse(undefined), /type.text/)
  draft.people[0]!.name = 'Grace'
  assert.equal(saved.people[0]!.name, 'Ada')
  draft.low = '03'
  draft.high = '12'
  assert.deepEqual(Form.parse(draft), { low: 3, high: 12, people: [{ name: 'Grace' }] })
  const numeric = object({ both: integer().nullable().optional(), defaulted: integer().default(1) })
  for (const key of ['both', 'defaulted']) {
    assert.throws(() => Reflect.apply(form, null, [numeric, key]), /blank/)
  }
})

test('reuse, named model references, nominal IDs, tagged alternatives and patches', () => {
  const id = '10000000-0000-4000-b000-000000000001'
  const host = Member.parse({ id, name: 'A', email: values.email })
  assert.equal(MemberId.parse(id), host.id)
  assert.throws(() => MemberId.parse('x'), /format.uuid/)
  const workshop = Workshop.parse({
    ...values, host, id, publishedAt: null, sessions: [{
      startsAt: '09:00', endsAt: '10:30', speakers: [host],
      venue: { kind: 'online', link: 'https://example.org/studio' },
    }],
  })
  assert.equal(workshop.price, 0)
  assert.equal(Invitation.shape.title, Event.shape.title)
  assert.deepEqual(WorkshopPatch.parse({}), {})
  assert.deepEqual(WorkshopPatch.parse({ notes: null }), { notes: null })
  const delta = WorkshopPatch.parse({ startsOn: '2030-03-01' })
  assert.throws(() => WorkshopPatch.applyTo(workshop, delta), /endsOn.*compare.gte/)
  assert.throws(() => WorkshopPatch.applyTo(workshop, { ...delta, capacity: 0 }),
    /capacity.*integer.minimum[\s\S]*endsOn.*compare.gte/)
  assert.throws(() => WorkshopPatch.applyTo(workshop, JSON.parse('[]')), /type.object/)
  assert.throws(() => WorkshopPatch.applyTo(workshop, JSON.parse('{"id":"10000000-0000-4000-b000-000000000001"}')), /unknown_key/)
  const annotated = WorkshopPatch.applyTo(workshop, { notes: 'Bring paper' })
  const updated = WorkshopPatch.applyTo(annotated, { price: 9.95 })
  assert.equal(updated.notes, annotated.notes)
  assert.equal(WorkshopPatch.applyTo(annotated, { notes: null }).notes, null)
  assert.equal(annotated.price, 0)
  assert.equal(workshop.startsOn, values.startsOn)
  assert.throws(() => WorkshopPatch.applyTo(workshop, JSON.parse('{"id":"bad"}')), /unknown_key/)
  assert.throws(() => WorkshopPatch.parse({ startsOn: '2030-03-01', endsOn: values.endsOn }), /compare.gte/)
  assert.throws(() => WorkshopPatch.parse({ id }), /unknown_key/)
  assert.throws(() => Venue.parse({ kind: 'studio', link: 'x' }), /room.*required[\s\S]*link.*unknown_key/)
  assert.throws(() => Venue.parse({ kind: 'elsewhere' }), /kind.*variant.tag/)
  assert.throws(() => Venue.parse({}), /kind.*required/)
  const ir = toIR(app)
  assert.equal(ir.version, 3)
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(ir))), ir)
  const field = ir.models.find(m => m.name === 'Workshop')!.schema
  assert(field.kind === 'object')
  assert.deepEqual(field.fields.find(f => f.name === 'host')?.value, { kind: 'ref', name: 'Member' })
  assert.deepEqual(ir.inputs, [{ name: 'EventForm', model: 'Event', textFields: ['capacity'] }])
})

test('a failed unrelated field does not suppress a valid comparison, invalid operands do', () => {
  const range = object({ label: text(), end: time(), start: time() }).compare('end', '>', 'start')
  const dates = object({ start: date(), end: date().nullable() }).compare('end', '>=', 'start')
  assert.deepEqual(range.validate({ start: '12:30', end: '12:30:00' }).map(i => i.code), ['required', 'compare.gt'])
  assert.deepEqual(range.validate({ start: '25:00', end: '01:30', label: 'a' }).map(i => i.code), ['format.time'])
  assert.deepEqual(dates.validate({ start: '2028-02-29', end: null }), [])
  const money = form(object({ price: number().min(0.25) }))
  assert.equal(money.parse({ price: '2.5' }).price, 2.5)
  assert.throws(() => money.parse({ price: '2.' }), /type.number/)
  assert.throws(() => number().parse(Infinity), /type.number/)
  assert.throws(() => number().min(NaN), /finite/)
  assert.throws(() => integer().default(9.5), /integer/)
})

test('application refinements are explicit, local, typed and never silently exported', () => {
  const internal = email().refine(s => s.endsWith('@example.org'), {
    code: 'app.company', message: 'Use your work email.',
  })
  assert.equal(internal.parse('a@example.org'), 'a@example.org')
  assert.equal(internal.validate('a@example.net')[0]?.message, 'Use your work email.')
  assert.equal(internal.validate('x')[0]?.code, 'format.email')
  assert.throws(() => toIR({ Internal: internal }), /refine/)
  assert.deepEqual(internal['~standard'].validate('a@example.org'), { value: 'a@example.org' })
  const local = EventForm.refine(e => e.capacity <= 10,
    Event.fields.capacity.issue('app.room', 'This room has ten seats.'))
  const draft = EventForm.from(values)
  assert.deepEqual(local.validate(draft), [{ code: 'app.room', path: ['capacity'], message: 'This room has ten seats.' }])
  assert.equal(local.validate({ ...draft, capacity: '-' })[0]?.code, 'type.integer')
  assert.equal(local.parse({ ...draft, capacity: '8' }).capacity, 8)
  assert.throws(() => Event.refine(() => true, { code: 'app.', message: 'Issue' }), /app\./)
  assert.throws(() => Event.refine(() => true, { code: 'app.code', message: 'Issue', path: [-1] }), /path/)
})
