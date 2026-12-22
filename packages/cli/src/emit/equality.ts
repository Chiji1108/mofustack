import { folded } from './text.js'
import type { Value } from './model.js'

type Lang = 'swift' | 'kotlin' | 'rust'

// Only specialize fields where the host's default equality differs from schema equality.
function predicate(value: Value, lang: Lang): string | undefined {
  const swift = lang === 'swift', rust = lang === 'rust'
  switch (value.kind) {
    case 'text': {
      if (folded(value.format)) {
        return swift ? 'a.lowercased() == b.lowercased()' : rust ? 'a.eq_ignore_ascii_case(b)' : 'a.equals(b, ignoreCase = true)'
      }
      if (value.format === 'time' || value.format === 'dateTime') {
        const key = rust ? (value.format === 'time' ? 'mofu_time_key' : 'mofu_date_time_key')
          : 'MofuFormats.' + value.format + 'Key'
        return `${key}(a) == ${key}(b)`
      }
      // Swift String.== uses Unicode canonical equivalence. Preserve exact scalar sequences.
      return swift && !value.format ? 'a.utf8.elementsEqual(b.utf8)' : undefined
    }
    case 'brand': {
      const rule = value.rule
      if (folded(rule.format)) return // The identifier constructor stores the canonical case.
      const inner = predicate(rule, lang)
      const raw = swift ? '.rawValue' : rust ? '.as_str()' : '.value'
      return inner?.replace(/\b[ab]\b/g, name => name + raw)
    }
    case 'number': return lang === 'kotlin' ? 'a == b' : undefined // Avoid boxed Double.equals for signed zero.
    case 'object':
    case 'variant': return swift ? 'a.sameValue(as: b)' : rust ? 'a.same_value(b)' : 'a.sameValueAs(b)'
    case 'nullable':
    case 'optional':
    case 'presence':
    case 'array': {
      const inner = equality(value.kind === 'array' ? value.items : value.inner, lang)
      if (!inner) return
      const name = value.kind === 'array' ? 'List' : value.kind === 'presence' ? 'Field' : 'Optional'
      if (rust) return `mofu_same_${name.toLowerCase()}(a, b, ${inner})`
      return `mofuSame${name}(a, b) ${inner}`
    }
    default: return
  }
}

export function equality(value: Value, lang: Lang): string | undefined {
  const body = predicate(value, lang)
  if (!body) return
  if (lang === 'rust') return `|a, b| ${body}`
  return lang === 'swift' ? `{ a, b in ${body} }` : `{ a, b -> ${body} }`
}
