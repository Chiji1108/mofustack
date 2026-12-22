import { emoji, hostname, object, slug, text, uint32, ulid, type Infer } from '@mofustack/schema'

export const Reaction = object({
  icon: emoji(),
  count: uint32().min(1).default(1),
})

// Imported avatars may have been stored without an emoji presentation selector.
export const Avatar = object({
  icon: emoji({ allowUnqualified: true }).default('🐾'),
})

export const Channel = object({
  id: ulid().brand('ChannelId'),
  handle: text().trimmed().startsWith('@').min(2),
  topic: slug(),
  server: hostname(),
  icon: emoji().default('🐾'),
})

export type Reaction = Infer<typeof Reaction>
export type Avatar = Infer<typeof Avatar>
