import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import source from './source.json' with { type: 'json' }

// Independent oracle. Read the displayed emoji in the official fixture and verify it against the hex column.
function rows(allowUnqualified: boolean) {
  const cases = []
  const counts = new Map<string, number>()
  for (const [line, hex, status, icon] of readFileSync('tests/unicode/emoji-test.txt', 'utf8')
    .matchAll(/^([\dA-F ]+);\s*([\w-]+)\s+# (\S+)/gm)) {
    assert(icon && hex && status)
    assert.deepEqual([...icon].map(c => c.codePointAt(0)), hex.trim().split(/\s+/).map(s => parseInt(s, 16)))
    counts.set(status, (counts.get(status) ?? 0) + 1)
    const valid = status === 'fully-qualified' || (allowUnqualified && status !== 'component')
    const input = { icon }
    if (valid) cases.push({ id: line, input, output: allowUnqualified ? input : { icon, count: 1 } })
    else cases.push({ id: line, input, issues: [{ path: ['icon'], code: 'format.emoji' }] })
  }
  assert.deepEqual(Object.fromEntries(counts), source.counts)
  for (const icon of [
    '', 'hello', 'あ', '🐾🐾', ' 🐾', '🐾\n', '1', '🇦', '🇦🇦', '🐾\uFE0F', '❤\uFE0E', '❤️❤️',
    '🇯🇵🇯🇵', '1️⃣1️⃣', '🏻👍', '👍🏻🏻', '👍\u0301', '🐾‍🐾', '\uFE0F', '\u200D', '👨‍', '‍👩', '🏴\u{e0067}',
  ]) cases.push({ id: JSON.stringify(icon), input: { icon }, issues: [{ path: ['icon'], code: 'format.emoji' }] })
  cases.push({ id: 'type', input: { icon: 1 }, issues: [{ path: ['icon'], code: 'type.text' }] })
  cases.push({ id: 'null', input: { icon: null }, issues: [{ path: ['icon'], code: 'not_nullable' }] })
  return cases
}

export const emojiCases = {
  Reaction: [...rows(false), { id: 'required', input: {}, issues: [{ path: ['icon'], code: 'required' }] }],
  Avatar: [...rows(true), { id: 'default', input: {}, output: { icon: '🐾' } }],
}
