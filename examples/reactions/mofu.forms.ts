import { form } from '@mofustack/forms'
import { Reaction } from './mofu.schema.ts'

export * from './mofu.schema.ts'
export const ReactionForm = form(Reaction)
