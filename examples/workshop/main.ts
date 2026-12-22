import { Event, EventForm, Workshop, WorkshopPatch } from './mofu.forms.ts'
import { formatIssue, ValidationError } from '@mofustack/schema'

const original = Event.create({
  title: 'Woodblock Printing', email: 'studio@example.org', capacity: 12,
  startsOn: '2028-03-12', endsOn: '2028-03-14',
})
const draft = EventForm.from(original)
draft.capacity = '-'
for (const issue of EventForm.fields.capacity.validate(draft.capacity)) {
  console.log(`${issue.path.join('.')} "${draft.capacity}" [${issue.code}] ${formatIssue(issue, 'ja')}`)
}
draft.capacity = '0032'
const event = EventForm.parse(draft)
console.log(`Saved "${draft.capacity}" as ${event.capacity} seats. Original capacity is still ${original.capacity}.`)

const host = {
  id: '10000000-0000-4000-b000-000000000001',
  name: 'Ada', email: event.email,
}
const workshop = Workshop.create({
  ...event,
  id: '20000000-0000-4000-b000-000000000002',
  host,
  publishedAt: null,
  notes: 'Bring paper',
  sessions: [{
    startsAt: '09:00', endsAt: '10:30', speakers: [host],
    venue: { kind: 'studio', room: '2A' },
  }],
})
// A patch can be valid alone and conflict with a field that did not change.
const change = WorkshopPatch.create({ startsOn: '2028-03-18' })
try {
  WorkshopPatch.applyTo(workshop, change)
} catch (error) {
  if (!(error instanceof ValidationError)) throw error
  console.log('Update rejected.', error.message)
}

const updated = WorkshopPatch.applyTo(workshop, { notes: null, capacity: 16 })
console.log(updated.title, { capacity: updated.capacity, price: updated.price, notes: updated.notes })
