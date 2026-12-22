import {
  array, date, dateTime, email, integer, number, object, text, time, url, uuid, variant,
  type Infer,
} from '@mofustack/schema'

export const Event = object({
  title: text().min(1).max(60),
  email: email(),
  capacity: integer().min(1).max(200),
  startsOn: date(),
  endsOn: date(),
}).compare('endsOn', '>=', 'startsOn')

export type Event = Infer<typeof Event>

export const MemberId = uuid().brand('MemberId')
export const Member = object({
  id: MemberId,
  name: text().min(1).max(50),
  email: Event.shape.email,
})

export const Venue = variant('kind', {
  undecided: object({}),
  online: object({ link: url() }),
  studio: object({ room: text().nonempty(), floor: integer().optional() }),
})

export const Session = object({
  startsAt: time(),
  endsAt: time(),
  speakers: array(Member).min(1),
  venue: Venue,
}).compare('endsAt', '>', 'startsAt')

export const Workshop = Event.extend({
  id: uuid().brand('WorkshopId'),
  host: Member,
  sessions: array(Session).min(1).max(20),
  price: number().min(0).max(9999.99).default(0),
  publishedAt: dateTime().nullable(),
  notes: text().max(500).nullable().optional(),
})

export const WorkshopPatch = Workshop.omit('id', 'host').partial()
export const Invitation = Event.pick('title', 'startsOn', 'endsOn').extend({ recipient: Member })
export type Workshop = Infer<typeof Workshop>
export type WorkshopPatch = Infer<typeof WorkshopPatch>
