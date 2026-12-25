import type { Operator, Scalar } from '@mofustack/schema/ir'
import { version } from '../version.js'
import {
  bounds, checkOrdering, control, enumMember, header, indent, patchFields, quote, sortable, stringLiteral,
  type BackendOptions, type NativeField, type NativeForm, type NativeModel, type NativeObject, type Value,
} from './model.js'

const keywords = new Set(('associatedtype class deinit enum extension fileprivate func import init inout ' +
  'internal let open operator private precedencegroup protocol public rethrows static struct subscript ' +
  'typealias var break case catch continue default defer do else fallthrough for guard if in repeat return ' +
  'super switch throw where while as any false is nil some throws true try typealias await actor').split(' '))
const id = (name: string) => keywords.has(name) ? '\u0060' + name + '\u0060' : name
// Stored properties share a namespace with methods that need no label. Constructor labels and JSON keys stay as they are.
const property = (key: string) => ['validate', 'validated', 'hashValue'].includes(key) ? key + '_' : id(key)
// Swift argument labels accept most keywords unescaped. "inout" is parsed as a modifier.
const label = (name: string) => name === 'inout' ? id(name) : name

function typeName(v: Value): string {
  switch (v.kind) {
    case 'text': return 'String'
    case 'number': return 'Double'
    case 'integer':
    case 'int64': return 'Int64'
    case 'uint64': return 'UInt64'
    case 'bigInteger': return 'MofuBigInteger'
    case 'decimal': return `MofuDecimal<${count(v.precision)}, ${count(v.scale)}>`
    case 'instant': return 'MofuInstant'
    case 'bytes': return 'Data'
    case 'boolean': return 'Bool'
    case 'variant':
    case 'brand':
    case 'enum':
    case 'object': return v.name
    case 'array': return `[${typeName(v.items)}]`
    case 'nullable':
    case 'optional': return typeName(v.inner) + '?'
    case 'presence': return `MofuField<${typeName(v.inner)}>`
  }
}

/** Spell a number as a type. MofuSchema names those below 100. */
function count(n: number): string {
  return n < 100 ? '_' + n : `MofuCountPair<${count(Math.floor(n / 10))}, _${n % 10}>`
}

function call(name: string, args: string[]) {
  const inline = `${name}(${args.join(', ')})`
  return inline.length <= 100 ? inline : `${name}(\n${indent(args.join(',\n'))}\n)`
}

/** Spell a rule with the functions of MofuSchema, in the words of the schema. */
function rule(v: Value): string {
  const limits = bounds(v).flatMap((n, i) => n === undefined ? []
    : [`${i ? 'max' : 'min'}: ${v.kind === 'bigInteger' || v.kind === 'decimal' ? quote(String(n)) : n}`])
  switch (v.kind) {
    case 'text': {
      if (v.emoji) return `MofuRules.emoji(${v.emoji.allowUnqualified ? 'allowUnqualified: true' : ''})`
      const tests = (v.tests ?? []).map(t => '.' + t.op + (t.op === 'trimmed' ? '' : `(${stringLiteral(t.value, 'swift')})`))
      return call('MofuRules.text', [...limits, ...(v.format ? ['format: .' + v.format] : []),
        ...(tests.length ? [`tests: [${tests.join(', ')}]`] : [])])
    }
    case 'decimal': return call('MofuRules.decimal', [count(v.precision) + '.self', count(v.scale) + '.self', ...limits])
    case 'object':
    case 'variant':
    case 'brand':
    case 'enum': return `MofuRules.model(${v.name}.self)`
    case 'array': return `${rule(v.items)}.array(${limits.join(', ')})`
    case 'nullable':
    case 'optional':
    case 'presence': return `${rule(v.inner)}.${v.kind}()`
    default: return `MofuRules.${v.kind}(${limits.join(', ')})`
  }
}

function literal(type: Value, value: Scalar): string {
  if (value === null) return 'nil'
  if (type.kind === 'nullable') return literal(type.inner, value)
  if (typeof value !== 'string') return String(value)
  switch (type.kind) {
    case 'int64':
    case 'uint64': return value
    case 'bigInteger':
    case 'decimal':
    case 'instant': return `MofuRules.literal(${quote(value)})`
    case 'enum': return '.' + id(enumMember(value))
    default: return stringLiteral(value, 'swift')
  }
}

const block = (head: string, lines: string[]) => `${head} {\n${indent(lines.join('\n'))}\n}`

/** A parameter that a local variable for a field of the same name must not shadow. */
function parameter(name: string, fields: readonly NativeField[]) {
  return fields.some(f => f.name === name) ? name + '_' : name
}

function declarations(model: NativeObject, form?: NativeForm) {
  const { fields } = model
  const typed = (f: NativeField) => form?.textFields.has(f.name)
  const type = (f: NativeField) => typed(f) ? 'String' : typeName(f.type)
  const params = fields.map(f => {
    const fallback = typed(f) && f.type.kind === 'optional' ? ' = ""'
      : f.fallback !== undefined ? ` = ${model.name}.${model.defaultsName}.${id(f.name)}`
      : f.type.kind === 'optional' ? ' = nil' : f.type.kind === 'presence' ? ' = .missing' : ''
    return `${id(f.name)}: ${type(f)}${fallback}`
  })
  const parts = [
    fields.map(f => `public var ${property(f.name)}: ${type(f)}`).join('\n'),
    block(call('public init', params), fields.map(f => `self.${property(f.name)} = ${id(f.name)}`)),
  ]
  if (form) parts.push(block(`public init(_ value: ${model.name})`, fields.map(f => {
    const ref = `value.${property(f.name)}`
    return `self.${property(f.name)} = ${!typed(f) ? ref : control(f).blank ? ref + '.map { $0.description } ?? ""' : ref + '.description'}`
  })))
  return parts
}

const operators = { '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte', '==': 'eq', '!=': 'ne' } satisfies Record<Operator, string>

/** One call for each comparison. `value` tells where the checked field is at that point. */
function comparisons(model: NativeObject, target: string, value: (f: NativeField) => string, owner = '') {
  return model.checks.map(({ left, op, right }) => {
    const operand = (i: number) => {
      const f = model.fields[i]!
      return `${owner}Fields.${property(f.name)}, ${value(f)}`
    }
    return call(target + '.compare', [operand(left), '.' + operators[op], operand(right)])
  })
}

function unwrap(names: string[], condition: string[] = []) {
  const parts = [...condition, ...names.map(name => 'let ' + name)]
  if (!parts.length) return []
  const inline = parts.join(', ')
  return [inline.length <= 80 ? `guard ${inline} else { return nil }`
    : `guard ${parts.join(',\n      ')}\nelse { return nil }`]
}

/** What the shared package needs to know about a type. Apps do not see it without @_spi(Codegen). */
const hidden = (name: string, members: string[]) => `@_spi(Codegen)
nonisolated extension ${name} {
${indent(members.join('\n\n'))}
}`

function object(model: NativeObject, { codecs, ordering }: BackendOptions) {
  const { name, fields } = model
  const members = declarations(model)
  const defaults = fields.flatMap(f => f.fallback === undefined ? [] :
    [`public static let ${id(f.name)}: ${typeName(f.type)} = ${literal(f.type, f.fallback)}`])
  if (defaults.length) members.push(block(`public enum ${model.defaultsName}`, defaults))
  members.push(block('public enum Fields', fields.map(f =>
    `public static let ${property(f.name)} = ${call('MofuProperty', [quote(f.name), rule(f.type)])}`)))
  const sorted = ordering ? fields.filter(f => sortable(f.type)) : []
  if (sorted.length) members.push(block('public enum OrderBy', sorted.map(f => {
    const key = property(f.name)
    return block(`public static func ${key}(_ a: ${name}, _ b: ${name}) -> Bool`, [`Fields.${key}.precedes(a.${key}, b.${key})`])
  })))

  const visits = fields.map(f => {
    const key = property(f.name)
    return `fields.add(Fields.${key}, self.${key}, other.${key})`
  })
  const internals = [block('public func mofuVisit(_ other: Self, _ fields: inout some MofuVisitor)', visits)]
  if (model.checks.length) {
    internals.push(block('public func mofuRelate(_ fields: inout MofuCollector)',
      comparisons(model, 'fields', f => 'self.' + property(f.name))))
  }
  if (codecs) {
    const input = parameter('fields', fields)
    internals.push(block(`public static func mofuRead(_ ${input}: inout MofuReader) -> Self?`, [
      ...fields.map(f => `let ${id(f.name)} = ${input}.read(Fields.${property(f.name)}${
        f.fallback === undefined ? '' : `, default: ${model.defaultsName}.${id(f.name)}`})`),
      ...comparisons(model, input, f => id(f.name)),
      ...unwrap(fields.map(f => id(f.name))),
      'return ' + call('Self', fields.map(f => `${label(f.name)}: ${id(f.name)}`)),
    ]))
  }
  const target = model.patchOf
  if (target) internals.push(
    'public static var mofuEmpty: Self { Self() }',
    block(`public mutating func mofuVisit(_ saved: inout ${target.name}, _ fields: inout MofuChanges)`,
      patchFields(model).map(f => `fields.add(${quote(f.name)}, &self.${property(f.name)}, &saved.${property(f.name)})`)))
  return `${block(`public nonisolated struct ${name}: ${target ? 'MofuPatch' : 'MofuObject'}${codecs ? ', Codable' : ''}`, [members.join('\n\n')])}

${hidden(name, internals)}`
}

function form(form: NativeForm) {
  const { name, model, textFields } = form
  const { fields } = model
  const typed = (f: NativeField) => textFields.has(f.name)
  const input = parameter('fields', fields)
  const members = declarations(model, form)
  members.push(block('public enum Fields', fields.map(f => {
    const key = property(f.name), source = `${model.name}.Fields.${key}`
    return `public static let ${key} = ${typed(f) ? `MofuControl(${source})` : source}`
  })))
  // Swift's synthesized equality folds canonically equivalent Unicode. Editing must retain raw spelling.
  members.push(block('public static func == (a: Self, b: Self) -> Bool', [fields.map(f => {
    const key = property(f.name)
    return `Fields.${key}.sameInput(a.${key}, b.${key})`
  }).join('\n    && ')]))
  const read = fields.filter(typed)
  const collect = block(`public func mofuCollect(_ ${input}: inout MofuCollector) -> ${model.name}?`, [
    ...fields.map(f => {
      const args = `Fields.${property(f.name)}, self.${property(f.name)}`
      return typed(f) ? `let ${id(f.name)} = ${input}.read(${args})` : `${input}.check(${args})`
    }),
    ...comparisons(model, input, f => typed(f) ? id(f.name) : 'self.' + property(f.name), model.name + '.'),
    ...unwrap(read.map(f => id(f.name))),
    'return ' + call(model.name, fields.map(f => `${label(f.name)}: ${typed(f) ? id(f.name) : 'self.' + property(f.name)}`)),
  ])
  return `${block(`public nonisolated struct ${name}: MofuDraft`, [members.join('\n\n')])}

${hidden(name, [collect])}`
}

function variant({ name, tag, cases }: Extract<NativeModel, { kind: 'variant' }>, codecs: boolean) {
  const visit = cases.map(c => c.model
    ? `case let (.${id(c.name)}(a), .${id(c.name)}(b)): visitor.object(${quote(c.name)}, a, b)`
    : `case (.${id(c.name)}, .${id(c.name)}): visitor.empty(${quote(c.name)})`)
  const internals = [
    `public static let mofuTag = ${quote(tag)}
public static let mofuCases = [${cases.map(c => quote(c.name)).join(', ')}]`,
    `public func mofuVisit(_ other: Self, _ visitor: inout some MofuCaseVisitor) {
    switch (self, other) {
${indent(visit.join('\n'))}
    default: break
    }
}`]
  if (codecs) internals.push(`public static func mofuRead(_ name: String, _ payload: inout MofuPayload) -> Self? {
    switch name {
${indent(cases.map(c => `case ${quote(c.name)}: ${c.model ? `payload.object().map(Self.${id(c.name)})` : `payload.empty(Self.${id(c.name)})`}`).join('\n'))}
    default: nil
    }
}`)
  return `${block(`public nonisolated enum ${name}: MofuVariant${codecs ? ', Codable' : ''}`,
    cases.map(c => `case ${id(c.name)}${c.model ? `(${c.model})` : ''}`))}

${hidden(name, internals)}`
}

function render(model: NativeModel, options: BackendOptions): string {
  const conformance = options.codecs ? ', Codable' : ''
  switch (model.kind) {
    case 'object': return object(model, options)
    case 'form': return form(model)
    case 'variant': return variant(model, options.codecs)
    case 'enum': return block(`public nonisolated enum ${model.name}: String, MofuEnum${conformance}`,
      [`case ${model.values.map(s => s === enumMember(s) ? id(s) : id(enumMember(s)) + ' = ' + quote(s)).join(', ')}`])
    case 'brand': return block(`public nonisolated struct ${model.name}: MofuBrand${conformance}`, [`public let rawValue: String

@_spi(Codegen) public static let mofuText = ${rule(model.rule)}
@_spi(Codegen) public init(mofuChecked rawValue: String) { self.rawValue = rawValue }`])
  }
}

export function swift(models: readonly NativeModel[], options: BackendOptions): Map<string, string> {
  checkOrdering(models, options)
  const body = models.map(m => render(m, options)).join('\n\n')
  const imports = (/\bData\b/.test(body) ? 'public import Foundation\n' : '') + '@_spi(Codegen) public import MofuSchema'
  return new Map([['Models.swift', `${header(`MofuSchema ${version}`)}\n${imports}\n\n${body}\n`]])
}
