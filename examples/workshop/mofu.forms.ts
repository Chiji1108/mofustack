import { form } from '@mofustack/forms'
import type { Input } from '@mofustack/schema'
import { Event } from './mofu.schema.ts'

export * from './mofu.schema.ts'
export const EventForm = form(Event)
export type EventForm = Input<typeof EventForm>
