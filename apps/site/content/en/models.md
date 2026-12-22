# Reuse models

Share a field definition, derive a smaller model, and describe alternatives with a tag.

## Name the shared parts [#compose]

```ts
import { array, email, object, text, uuid, variant } from '@mofustack/schema'

export const SpeakerId = uuid().brand('SpeakerId')
export const Speaker = object({
  id: SpeakerId,
  name: text().nonempty(),
  email: email(),
})

export const Session = object({
  title: text().nonempty(),
  speakers: array(Speaker).min(1),
})
```

A brand prevents an ID from being passed where another brand is required. Parse the string at the input boundary. Export a shared model once so the generator can reference it by name.

## Derive a view or an update [#derive]

```ts
const Badge = Speaker.pick('name').extend({ room: text() })
const PublicSpeaker = Speaker.omit('email')
const Change = Speaker.omit('id').partial()
const label = Badge.create({ name: 'Ema', room: 'A' })
console.log(label.room) // A
```

The original declaration stays unchanged. `extend` adds fresh names. `partial` makes the top level optional and removes its defaults. Apply [updates](/docs/updates) to a complete record before saving.

## Select one shape by tag [#variant]

```ts
const Venue = variant('kind', {
  studio: object({ room: text().nonempty() }),
  online: object({ meetingId: text() }),
})

const venue = Venue.create({ kind: 'studio', room: 'West' })
if (venue.kind === 'studio') console.log(venue.room) // West
```

Each branch owns its fields. The union supplies `kind`. Leave that key out of the branch declarations. The generators emit a Swift enum, a Kotlin sealed interface, and a Rust enum.

## Locate a nested issue [#nested]

```ts
const issues = Session.validate({
  title: 'Print club',
  speakers: [{ id: 'dcb5f442-705a-4eaa-9786-e18f08344ab9', name: '', email: 'a@example.org' }],
})
console.log(issues[0]?.path) // ["speakers", 0, "name"]
```

Try the [nested model](/playground?example=workshop&view=validate). Delete the speaker’s email to see a `required` error at the same array index.
