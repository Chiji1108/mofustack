import { object, text, integer, type Infer } from '@mofustack/schema'

export const Profile = object({
  name: text().min(1).max(50),
  age: integer().min(0).max(150).optional(),
  bio: text().max(500).nullable(),
})

export type Profile = Infer<typeof Profile>
