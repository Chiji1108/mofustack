import { form } from '@mofustack/forms'
import { date, email, integer, object, text, uuid, variant, type BrandInput, type Infer, type Input, type JsonInput } from '@mofustack/schema'
import type { StandardSchemaV1 } from '@standard-schema/spec'
import { Profile } from '../examples/profile/mofu.schema.ts'
import { Event, EventForm, Workshop, WorkshopPatch, MemberId, Venue } from '../examples/workshop/mofu.forms.ts'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends
  (<T>() => T extends B ? 1 : 2) ? true : false
type Assert<T extends true> = T
const ProfileForm = form(Profile)
const ageText: string = ProfileForm.from(Profile.parse({ name: 'Ada', bio: null })).age
export const age: number | undefined = ProfileForm.fields.age.parse(ageText)
type Draft = Omit<Event, 'capacity'> & { capacity: string }
export type Assertions = [
  Assert<Equal<Input<typeof ProfileForm>, { name: string; age?: string; bio: string | null }>>,
  Assert<Equal<Infer<typeof ProfileForm>, Profile>>,
  Assert<Equal<Infer<typeof ProfileForm.fields.age>, number | undefined>>,
  Assert<Equal<Input<typeof MemberId>, BrandInput<'MemberId'>>>,
  Assert<Equal<JsonInput<typeof MemberId>, string>>,
  Assert<Equal<JsonInput<typeof Workshop>['host']['id'], string>>,
  Assert<Equal<typeof EventForm.fields.capacity.name, 'capacity'>>,
  Assert<Equal<StandardSchemaV1.InferOutput<typeof EventForm>, Event>>,
  Assert<Equal<StandardSchemaV1.InferInput<typeof EventForm>, Input<typeof EventForm>>>,
  Assert<Equal<Infer<typeof WorkshopPatch>, Partial<Omit<Workshop, 'id' | 'host'>>>>,
  Assert<Equal<Input<typeof Workshop>['price'], number | undefined>>,
  Assert<Equal<Workshop['price'], number>>,
  Assert<Equal<Workshop['sessions'][number]['speakers'][number]['id'], Infer<typeof MemberId>>>,
]

declare const draft: Draft
declare const id: Infer<typeof MemberId>
export const event: Event = EventForm.parse(draft)
export const raw: Draft = EventForm.from(event)
export const input: Input<typeof EventForm> = draft
export const host: Workshop['host']['id'] = id
// @ts-expect-error Different nominal IDs
export const wrong: Workshop['id'] = id
// @ts-expect-error Unvalidated input
export const unvalidated: typeof id = 'abcd'
declare const rawId: string
declare const built: Workshop
export const fromString: Workshop = Workshop.create({ ...built, id: rawId })
export const fromChecked: Workshop = Workshop.create(built)
export const venue = Venue.create({ kind: 'undecided' })
// @ts-expect-error typed construction rejects a checked ID from the wrong domain
Workshop.create({ ...built, id })
// @ts-expect-error this holds for nested fields as well
Workshop.create({ ...built, host: { ...built.host, id: built.id } })
// @ts-expect-error a blank tag is incomplete while choosing a venue in the editor
Venue.create({ kind: '' })
// @ts-expect-error the tag narrows the input fields
Venue.create({ kind: 'online', room: '2A' })
const S = object({ name: text(), email: email(), count: integer(), date: date() })
const Extra = S.omit('name').extend({ id: uuid().brand('OtherId') })
export const contact: Input<typeof Extra> = { email: 'host@example.com', date: '2026-01-01', count: 1, id: 'raw' }
// @ts-expect-error Numeric controls are explicit, unknown keys rejected
form(S, 'email')
// @ts-expect-error The meaning of blank would be ambiguous
form(object({ x: integer().nullable().optional() }), 'x')
// @ts-expect-error A default does not imply resetting a blank to that default
form(object({ x: integer().default(4) }), 'x')
// @ts-expect-error No unrecognized pick fields
S.pick('typo')
// @ts-expect-error Existing fields cannot be silently redefined
S.extend({ name: integer() })
// @ts-expect-error Comparison operands must have compatible types
S.compare('count', '>=', 'date')
// @ts-expect-error Only ordered formats, not emails
S.compare('email', '>=', 'date')
// @ts-expect-error Missing target
S.compare('count', '<', 'typo')
// @ts-expect-error Typo in field path
Event.fields.emial.validate('x')

export function venueTitle(value: Infer<typeof Venue>) {
  if (value.kind === 'online') {
    // @ts-expect-error Discriminant narrows to online
    void value.room
    return value.link
  }
  return value.kind === 'studio' ? value.room : 'To be announced'
}

// @ts-expect-error A case cannot contain the discriminator
variant('kind', { a: object({ kind: text() }), b: object({}) })
// @ts-expect-error Null has no field on which to discriminate
variant('kind', { a: S.nullable(), b: object({}) })
// @ts-expect-error A tag-only case has no additional fields
export const invalidVenue: Infer<typeof Venue> = { kind: 'undecided', link: 'x' }

// @ts-expect-error Omitted fields cannot be supplied in typed changes
WorkshopPatch.applyTo({} as Workshop, { id: 'no' })
export const ordered = object({ a: date().optional(), b: date().optional() }).compare('b', '>', 'a')
export const counts = object({ a: integer().default(1), b: integer() }).compare('b', '>=', 'a')
// @ts-expect-error Even optional operands need matching formats
object({ when: date().optional(), email: email().optional() }).compare('when', '>', 'email')
