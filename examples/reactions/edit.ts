import { Avatar, Channel, Reaction, ReactionForm } from './mofu.forms.ts'
import { normalizeText } from '@mofustack/schema'

const topic = normalizeText('　Print-Club ', 'trim', 'asciiLower')
const valid = Channel.fields.topic.parse(topic)
const imported = Avatar.parse({ icon: '❤' })
const start = Reaction.create({ icon: '🐾' })
let editor = ReactionForm.edit(start)
for (const icon of process.argv.slice(2)) {
  editor = editor.set('icon', icon).commit()
  console.log(editor.field('icon').error?.code ?? editor.saved?.icon)
}
console.log(valid, imported.icon, editor.saved?.icon)
