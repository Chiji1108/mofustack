import { folded } from './text.js'
import { core, indent, snakeCase, type NativeObject, type Value } from './model.js'

type Lang = 'swift' | 'kotlin' | 'rust'

export function sortable(value: Value) {
  const { kind } = core(value)
  return kind !== 'array' && kind !== 'object' && kind !== 'variant'
}

// Use the same scalar keys as sameValue(). The caller validates once before sorting.
function expression(v: Value, lang: Lang, left: string, right: string, borrowed = false): string {
  const swift = lang === 'swift', rust = lang === 'rust'
  if ('inner' in v) {
    const field = v.kind === 'presence'
    const inner = expression(v.inner, lang, 'x', 'y', true)
    if (rust) {
      const ref = field ? '.supplied()' : '.as_ref()'
      const args = `${left}${ref}, ${right}${ref}, |x, y| `
      const body = args.length + inner.length <= 60 ? inner : `{\n${indent(inner)}\n}`
      return `mofu_cmp_optional(${args}${body})`
    }
    if (swift) {
      const ref = field ? '.supplied' : ''
      const call = `mofuLessOptional(${left}${ref}, ${right}${ref})`
      return `${call} { x, y in\n${indent(inner)}\n}`
    }
    const name = field ? 'Field' : 'Optional'
    return `mofuCompare${name}(${left}, ${right}) { x, y ->\n${indent(inner)}\n}`
  }

  const raw = v.kind === 'brand' ? (swift ? '.rawValue' : rust ? '.as_str()' : '.value')
    : v.kind === 'enum' ? (swift ? '.rawValue' : rust ? '.as_str()' : '.wire') : ''
  const fmt = v.kind === 'text' ? v.format : v.kind === 'brand' ? v.rule.format : undefined
  function key(name: string) {
    const s = name + raw
    if (fmt === 'time' || fmt === 'dateTime') {
      const fn = rust ? (fmt === 'time' ? 'mofu_time_key' : 'mofu_date_time_key') : 'MofuFormats.' + fmt + 'Key'
      return fn + '(' + (rust && !raw && !borrowed ? '&' : '') + s + ')'
    }
    if (folded(fmt) && !raw) return s + (swift ? '.lowercased()' : rust ? '.to_ascii_lowercase()' : '.lowercase()')
    return s
  }

  const a = key(left), b = key(right)
  const unicode = (v.kind === 'text' || v.kind === 'brand') && !fmt
  if (swift) {
    if (unicode) return `${a}.utf8.lexicographicallyPrecedes(${b}.utf8)`
    if (v.kind === 'bytes') return `${a}.lexicographicallyPrecedes(${b})`
    if (v.kind === 'boolean') return `!${a} && ${b}`
    return `${a} < ${b}`
  }
  if (rust) {
    const ref = (raw && a.endsWith('.as_str()')) || (borrowed && b === right) ? '' : '&'
    if (v.kind === 'number') return `mofu_cmp_number(${borrowed ? '*' : ''}${a}, ${borrowed ? '*' : ''}${b})`
    return `${a}.cmp(${ref}${b})`
  }
  if (unicode) return `mofuCompareText(${a}, ${b})`
  if (v.kind === 'number') return `if (${a} == ${b}) 0 else ${a}.compareTo(${b})`
  return `${a}.compareTo(${b})`
}

export function comparators(model: NativeObject, lang: Lang, id: (name: string) => string) {
  const fields = model.fields.filter(f => sortable(f.type))
  if (!fields.length) return ''
  const { name } = model
  const methods = fields.map(f => {
    const key = id(f.name)
    const expr = expression(f.type, lang, 'a.' + key, 'b.' + key)
    switch (lang) {
      case 'swift': return `public static func ${key}(_ a: ${name}, _ b: ${name}) -> Bool {
${indent(expr)}
}`
      case 'kotlin': return `val ${key} = Comparator<${name}> { a, b ->
${indent(expr)}
}`
      case 'rust': return `pub fn by_${snakeCase(f.name)}(a: &Self, b: &Self) -> std::cmp::Ordering {
${indent(expr)}
}`
    }
  }).join('\n\n')
  if (lang === 'rust') return methods
  return `${lang === 'swift' ? 'public enum' : 'object'} OrderBy {
${indent(methods)}
}`
}
