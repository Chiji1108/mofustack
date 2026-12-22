import { emojiVersion, normalizeText } from '@mofustack/schema'
import { Avatar, Channel, Reaction } from './mofu.schema.ts'

console.log('Unicode Emoji', emojiVersion)
for (const icon of ['🐾', '🇯🇵', '👍🏻', '👨‍👩‍👧‍👦', '1️⃣', '❤️', '❤', '🏻', '🐾🐾', 'hello']) {
  const result = Reaction.safeParse({ icon })
  console.log(icon, result.success ? 'ok' : result.error.issues[0]?.code)
}
console.log('Imported avatar', Avatar.parse({ icon: '❤' }))

const channel = Channel.create({
  id: '01arz3ndektsv4rrffq69g5fav',
  handle: '@PrintClub',
  topic: normalizeText('　Print-Club ', 'trim', 'asciiLower'),
  server: 'example.org',
})
console.log(channel.topic, channel.icon)
