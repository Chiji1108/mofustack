import { array, boolean, enumOf, integer, object, text, type Infer, type Input } from '@mofustack/schema'
import type { StandardSchemaV1 } from '@standard-schema/spec'
import { Profile } from '../examples/profile/mofu.schema.ts'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends
  (<T>() => T extends B ? 1 : 2) ? true : false
type Assert<T extends true> = T
type Expected = { name: string; age?: number; bio: string | null }
export type Checks = [
  Assert<Equal<Profile, Expected>>,
  Assert<Equal<ReturnType<typeof Profile.parse>, Expected>>,
  Assert<Equal<Parameters<typeof Profile.create>[0], Expected>>,
  Assert<Equal<ReturnType<typeof Profile.create>, Expected>>,
  Assert<Equal<StandardSchemaV1.InferInput<typeof Profile>, Expected>>,
  Assert<Equal<StandardSchemaV1.InferOutput<typeof Profile>, Expected>>,
]

const valid: Profile = { name: 'Ada', bio: null }
const withAge: Profile = { ...valid, age: 0, bio: '' }
// @ts-expect-error bio must be supplied
Profile.create({ name: 'Ada' })
// @ts-expect-error no implicit coercion
Profile.create({ name: 'Ada', age: '25', bio: null })
// @ts-expect-error extra field on a literal
Profile.create({ ...valid, typo: false })
const patch = Profile.partial()
const nested = object({ users: array(Profile), public: boolean().nullable().optional() })
export type MoreChecks = [
  Assert<Equal<Infer<typeof patch>, Partial<Expected>>>,
  Assert<Equal<Infer<typeof nested>, { users: Expected[]; public?: boolean | null }>>,
]

export const edits: Infer<typeof patch>[] = [{}, { bio: null }, { bio: 'New' }]
export const rejected: Profile[] = [
  // @ts-expect-error name is required
  { bio: null },
  // @ts-expect-error bio is nullable but required
  { name: 'Ada' },
  // @ts-expect-error absence is different from null
  { ...valid, age: null },
  // @ts-expect-error exactOptionalPropertyTypes rules out explicit undefined
  { ...valid, age: undefined },
  // @ts-expect-error no string coercion
  { ...valid, age: '12' },
  // @ts-expect-error extra field on a literal
  { ...withAge, typo: false },
]

// @ts-expect-error arrays cannot contain missing entries
array(text().optional())
// @ts-expect-error mixed primitive type
object({ age: Number })
// @ts-expect-error length belongs to text, not integers
integer().length(2)
// @ts-expect-error negative numbers are possible, arbitrary arguments are not
integer().min('1')

const visibility = enumOf('private', 'team', 'public')
const settings = object({
  visibility: visibility.default('private'),
  retries: integer().nonnegative().default(0),
  caption: text().nullable().default('hello'),
  active: boolean().optional(),
})
type Settings = { visibility: 'private' | 'team' | 'public'; retries: number; caption: string | null; active?: boolean }
const list = array(settings)
const change = settings.partial()
export type CreationChecks = [
  Assert<Equal<Input<typeof settings>, Partial<Settings>>>,
  Assert<Equal<Infer<typeof settings>, Settings>>,
  Assert<Equal<StandardSchemaV1.InferInput<typeof list>, Partial<Settings>[]>>,
  Assert<Equal<StandardSchemaV1.InferOutput<typeof list>, Settings[]>>,
  Assert<Equal<Input<typeof change>, Partial<Settings>>>,
  Assert<Equal<Infer<typeof change>, Partial<Settings>>>,
]
export const defaults: Settings = settings.create({})
export const shared: Settings = settings.create({ visibility: 'team' })
// @ts-expect-error no implicit enum widening
visibility.default('typo')
// @ts-expect-error a default must be a value of this schema
integer().default('0')
// @ts-expect-error enumOf requires a case
enumOf()
// @ts-expect-error defaults apply to object fields only
array(boolean().default(false))
// @ts-expect-error functions are not portable defaults
text().default(() => 'now')
