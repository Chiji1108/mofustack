import { sortable } from './order.js'
import { equality } from './equality.js'
import { DefinitionError } from '@mofustack/schema'
import { catalog, emojiData, emojiRoot, emojiVersion, unicodeLicense, jsonSchema, type Format, type SchemaIR } from '@mofustack/schema/ir'
import type { Target } from '../config.js'
import { checkModelName, core, header, indent, nativeModels, quote, stringLiteral, valueFeatures, type BackendOptions, type NativeModel, type Value } from './model.js'
import { swift } from './swift.js'
import { kotlin } from './kotlin.js'
import { cargoManifest, rust } from './rust.js'

export type { BackendOptions }
export type TemplateReader = (file: string) => string
type Language = Exclude<Target, 'json-schema'>

interface Backend {
  file: string
  ext: string
  render: (model: NativeModel, options: BackendOptions) => string
}

const backends = {
  swift: { file: 'Models.swift', ext: 'swift', render: swift },
  kotlin: { file: 'Models.kt', ext: 'kt', render: kotlin },
  rust: { file: 'models.rs', ext: 'rs', render: rust },
} satisfies Record<Language, Backend>

const pretty = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

function formatFlags(used: ReadonlySet<Format>) {
  const any = (...keys: Format[]) => keys.some(key => used.has(key))
  const checks = {
    date: any('date'), time: any('time'), dateTime: any('dateTime'), uuid: any('uuid'), ulid: any('ulid'),
    base64: any('base64'), slug: any('slug'), ipv4: any('ipv4'), hostname: any('hostname'), email: any('email'), url: any('url'),
  } satisfies Record<Format, boolean>
  const host = any('email', 'url', 'hostname', 'ipv4')
  return {
    ...checks, host,
    calendar: any('date', 'dateTime'), clock: any('time', 'dateTime'),
    calendarDigits: any('date', 'time', 'dateTime'),
    parseDigits: host || any('date', 'time', 'dateTime'),
    hexDigits: any('uuid', 'url'), letters: host || any('ulid', 'base64'),
    byteSlice: [...used].some(key => key !== 'url'),
  }
}

function messages(lang: Language, features: ReturnType<typeof valueFeatures>) {
  const codes = Object.keys(catalog.en) as (keyof typeof catalog.en)[]
  return codes.filter(c => {
    if (c === 'type.bigint' || c === 'type.bytes' || c.startsWith('codec.') || c === 'json.syntax') return false
    if (/^text\.(trimmed|startsWith|endsWith|includes)$/.test(c)) return features.literals
    if (c.startsWith('patch.')) return features.patches
    if (c === 'format.emoji') return features.emoji
    if (c.startsWith('format.')) return features.formats.has(c.slice(7) as Format)
    if (c === 'decimal.minimum' || c === 'decimal.maximum') return features.decimalBounds
    if (c.startsWith('decimal.')) return features.decimal
    if (c.startsWith('instant.')) return features.instant
    if (c.startsWith('bytes.')) return features.bytes
    if (/^(wide|int64|uint64)\.|^integer\.syntax$/.test(c)) return features.wide
    return true
  }).map(code => {
    const en = stringLiteral(catalog.en[code], lang), ja = stringLiteral(catalog.ja[code], lang)
    switch (lang) {
      case 'swift': return `case ${quote(code)}: locale == .ja ? ${ja} : ${en}`
      case 'kotlin': return `${quote(code)} -> if (locale == MofuLocale.JA) ${ja} else ${en}`
      case 'rust': {
        // Approximate rustfmt's 60-column tuple width for the English and Japanese catalogs.
        const pair = [en, ja].join(', ')
        const width = pair.replace(/[\u3000-\uffff]/gu, '  ').length
        return width <= 60 ? `${quote(code)} => (${pair}),`
          : `${quote(code)} => (\n    ${en},\n    ${ja},\n),`
      }
    }
  }).join('\n')
}

function emojiSource(lang: Language, template: string) {
  const notice = unicodeLicense.split('\n').map(line => ('// ' + line).trimEnd()).join('\n')
  const data = lang === 'rust'
    ? Array.from(atob(emojiData), (b, i) => (i % 18 === 0 ? '\n    ' : ' ') + b.charCodeAt(0) + ',').join('').slice(1)
    : emojiData.match(/.{1,88}/g)!.map(s => '        "' + s + '"').join(lang === 'swift' ? '\n        + ' : ' +\n')
  return notice + '\n\n' + template.replace('__VERSION__', emojiVersion).replace('__ROOT__', String(emojiRoot))
    .replace('__DATA__', data)
}

function support(lang: Language, options: BackendOptions, models: readonly NativeModel[], template: TemplateReader) {
  const { ext } = backends[lang]
  function read(name: string) {
    const file = (lang === 'rust' ? name.toLowerCase() : name) + '.' + ext
    return template(file).trimEnd()
  }
  const editors = models.some(m => m.kind === 'form')
  const forms = models.some(m => m.kind === 'form' && m.textFields.size)
  const fields = models.some(m => m.kind === 'object')
  const features = valueFeatures(models)
  const formats = features.formats.size > 0
  const { wide, big, decimal, instant, bytes, exact, decimals } = features
  const comparisons = new Set<string>()
  function inspect(value: Value) {
    if (!equality(value, lang)) return
    if ('inner' in value) {
      comparisons.add(value.kind === 'presence' ? 'Field' : 'Optional')
      inspect(value.inner)
    } else if (value.kind === 'array') {
      comparisons.add('List')
      inspect(value.items)
    }
  }
  for (const model of models) if (model.kind === 'object') for (const field of model.fields) inspect(field.type)
  const sorted = options.ordering
    ? models.flatMap(m => m.kind === 'object' ? m.fields.map(f => f.type).filter(sortable) : []) : []
  const enabled: Record<string, boolean> = {
    ...formatFlags(features.formats),
    orderOptional: sorted.some(v => 'inner' in v),
    orderField: sorted.some(v => v.kind === 'presence'),
    orderNumber: sorted.some(v => core(v).kind === 'number'),
    orderBytes: sorted.some(v => core(v).kind === 'bytes'),
    orderText: sorted.some(v => {
      const t = core(v)
      return (t.kind === 'text' && !t.format) || (t.kind === 'brand' && !t.rule.format)
    }),
    textTests: features.emoji || features.literals,
    sameOptional: comparisons.has('Optional'), sameList: comparisons.has('List'), sameField: comparisons.has('Field'),
    wide, big, decimal, instant, bytes, exact, digits: wide || decimal, conversions: forms || exact, parsedText: decimal || instant,
    fixedWide: features.fixedWide, decimalBounds: features.decimalBounds,
    decimalDefault: features.defaults.has('decimal'), instantDefault: features.defaults.has('instant'),
    comparisons: models.some(m => m.kind === 'object' && m.checks.length > 0),
    json: options.codecs, formats, forms, wireFields: options.codecs && fields,
    objects: fields || models.some(m => m.kind === 'variant'),
  }
  if (options.ordering && lang !== 'rust' && models.some(m => m.name === 'OrderBy')) {
    throw new DefinitionError('Rename the model "OrderBy" to enable generated comparators.')
  }
  const fixed = lang === 'rust' ? [] : [...decimals].map(([name, rule]) =>
    read('Fixed').replaceAll('__TYPE__', name).replaceAll('__P__', String(rule.precision)).replaceAll('__S__', String(rule.scale)))
  const parts = [read('Runtime'), formats && read('Formats'), forms && read('Forms'), editors && read('Editor'), options.codecs && read('Codec'),
    features.text && read('Text'), features.emoji && emojiSource(lang, read('Emoji')), exact && read('Exact'),
    lang === 'rust' && options.codecs && (features.fixedWide || bytes) && read('AsText'),
    wide && read('Wide'), (big || decimal) && lang !== 'kotlin' && read('Big'),
    decimal && read('Decimal'), ...fixed, instant && read('Instant'), bytes && read('Bytes')]
  // Standalone source files. Drop entire optional sections, including imports, before writing them.
  const raw = parts.filter(Boolean).join('\n\n')
  const result = raw.replace(/^[ \t]*\/\/ @if (\w+)\n([\s\S]*?)^[ \t]*\/\/ @end\n?/gm,
    (_, key: string, body: string) => {
      if (!Object.hasOwn(enabled, key)) throw new Error(`Unknown runtime feature "${key}".`)
      const [yes, no] = body.split(/^[ \t]*\/\/ @else\n/m)
      return (enabled[key] ? yes : no) ?? ''
    })
    .replace(/\n{3,}/g, '\n\n')
    .replace('package dev.mofustack.generated', 'package ' + options.kotlinPackage)
    .replace(/^( *)\/\/ @messages$/m, (_, pad: string) => indent(messages(lang, features), pad.length))
  if (/^\s*\/\/ @(if|else|end|messages)/m.test(result)) throw new Error('Invalid native runtime template.')
  const [imports, runtime, extra] = result.split(/^\/\/ @models$/m)
  if (imports === undefined || !runtime || extra !== undefined) throw new Error('Expected one native model insertion point.')
  const precision = lang === 'rust' && options.codecs && features.binary64
    ? '// Keep the serde_json "float_roundtrip" feature enabled to preserve number() values.' : ''
  const preamble = [header, precision, imports.trim()].filter(Boolean).join('\n')
  return { preamble, runtime: runtime.trim(), binary64: features.binary64 }
}

function checkPackage(name: string) {
  if (name.split('.').some(s => !/^[a-z][A-Za-z0-9_]*$/.test(s) ||
    /^(as|break|class|continue|do|else|false|for|fun|if|in|interface|is|null|object|package|return|super|this|throw|true|try|typealias|typeof|val|var|when|while)$/.test(s))) {
    throw new DefinitionError('Invalid kotlinPackage. Use a package such as com.example.models.')
  }
}

/** Generate files in memory from verified IR. Callers supply the version-matched native sources. */
export function emit(ir: SchemaIR, targets: readonly Target[], options: BackendOptions, template: TemplateReader): Map<string, string> {
  const output = new Map([['schema.ir.json', pretty(ir)]])
  const names = new Set<string>()
  for (const { name } of [...ir.models, ...ir.inputs]) {
    checkModelName(name)
    if (names.has(name.toLowerCase())) throw new DefinitionError(`Model names must differ by more than case. Rename ${name}.`)
    names.add(name.toLowerCase())
  }
  if (targets.includes('kotlin')) checkPackage(options.kotlinPackage)
  let models: NativeModel[] | undefined
  for (const target of targets) {
    if (target === 'json-schema') {
      for (const { name, schema } of ir.models) {
        const document = jsonSchema(schema, 'draft-2020-12', 'input', ir.models)
        output.set(`${name}.schema.json`, pretty({ ...document, title: name }))
      }
    } else {
      models ??= nativeModels(ir)
      const { file, render }: Backend = backends[target]
      const { preamble, runtime, binary64 } = support(target, options, models, template)
      if (target === 'rust' && options.rustCrate !== null) {
        output.set('Cargo.toml', cargoManifest(options.rustCrate ?? 'mofu-models', options.codecs, binary64))
      }
      output.set(file, [preamble, ...models.map(m => render(m, options)), runtime].join('\n\n') + '\n')
    }
  }
  return output
}
