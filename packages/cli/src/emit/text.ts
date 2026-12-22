import { indent, stringLiteral, type Value } from './model.js'
import type { Format, TextTest } from '@mofustack/schema/ir'

type Text = Extract<Value, { kind: 'text' }>
type Lang = 'swift' | 'kotlin' | 'rust'

export function folded(format?: Format) {
  return format === 'uuid' || format === 'hostname' || format === 'ulid'
}

export function canonical(format: Format | undefined, lang: Lang) {
  if (!folded(format)) return ''
  const upper = format === 'ulid'
  if (lang === 'rust') return upper ? 'to_ascii_uppercase' : 'to_ascii_lowercase'
  const name = upper ? 'uppercase' : 'lowercase'
  return '.' + name + (lang === 'swift' ? 'd()' : '()')
}

function testExpression(test: TextTest, lang: Lang) {
  const swift = lang === 'swift', rust = lang === 'rust'
  if (test.op === 'trimmed') return rust ? 'MofuText::is_trimmed(value)' : 'MofuText.isTrimmed(value)'
  const text = stringLiteral(test.value, lang)
  if (swift) {
    switch (test.op) {
      case 'startsWith': return `value.utf8.starts(with: ${text}.utf8)`
      case 'endsWith': return `value.utf8.suffix(${text}.utf8.count).elementsEqual(${text}.utf8)`
      case 'includes': return `value.utf8.contains(${text}.utf8)`
    }
  }
  const name = test.op === 'includes' ? 'contains' : rust ? (test.op === 'startsWith' ? 'starts_with' : 'ends_with') : test.op
  return `value.${name}(${text})`
}

// Emit literal expressions, never executable schema-provided code or host regular expressions.
export function textTests(v: Text, lang: Lang) {
  if (v.emoji) {
    const loose = v.emoji.allowUnqualified
    switch (lang) {
      case 'swift': return `test: { MofuEmoji.matches($0, allowUnqualified: ${loose}) ? nil : MofuIssue("format.emoji") }`
      case 'kotlin': return `test = { if (MofuEmoji.matches(it, ${loose})) null else MofuIssue("format.emoji") }`
      case 'rust': return `(!mofu_emoji(value, ${loose})).then(|| MofuIssue::new("format.emoji"))`
    }
  }
  if (!v.tests?.length) return ''
  const checks = v.tests.map(t => {
    const passes = testExpression(t, lang)
    const code = `"text.${t.op}"`
    const literal = t.op !== 'trimmed' && stringLiteral(t.value, lang)
    switch (lang) {
      case 'swift': return `if !${passes} { return MofuIssue(${code}${literal ? ', expected: ' + literal : ''}) }`
      case 'kotlin': return `!${passes} -> MofuIssue(${code}${literal ? ', expected = ' + literal : ''})`
      case 'rust': return `if !${passes} {
    return Some(MofuIssue::new(${code})${literal ? '.expecting(' + literal + ')' : ''});
}`
    }
  }).join('\n')
  if (lang === 'swift') return `test: { value in\n${indent(checks)}\n    return nil\n}`
  if (lang === 'kotlin') return `test = { value ->\n    when {\n${indent(checks, 8)}\n        else -> null\n    }\n}`
  return checks + '\nNone'
}
