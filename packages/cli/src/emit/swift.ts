import { canonical, textTests } from './text.js'
import { comparators } from './order.js'
import { equality } from './equality.js'
import type { Scalar } from '@mofustack/schema/ir'
import {
  boundedDecimal, bounds, control, core, decimalBound, decimalDigits, decimalName, enumMember, indent, instantParts, patchFields, quote, stringLiteral, type BackendOptions,
  type NativeForm, type NativeModel, type NativeObject, type Value,
} from './model.js'

const keywords = new Set(('associatedtype class deinit enum extension fileprivate func import init inout ' +
  'internal let open operator private precedencegroup protocol public rethrows static struct subscript ' +
  'typealias var break case catch continue default defer do else fallthrough for guard if in repeat return ' +
  'super switch throw where while as any false is nil some throws true try typealias await actor').split(' '))
const id = (name: string) => keywords.has(name) ? '\u0060' + name + '\u0060' : name
// Stored properties share a namespace with parameterless methods and Hashable. Keep constructor labels and wire keys stable.
const property = (key: string) => ['validate', 'validated', 'evaluate', 'hashValue'].includes(key) ? key + '_' : id(key)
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
    case 'decimal': return decimalName(v)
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

function rule(v: Value, codecs: boolean): string {
  const [min, max] = bounds(v)
  const args = [
    min === undefined ? '' : `min: ${min}`, max === undefined ? '' : `max: ${max}`,
    v.kind === 'text' && v.format ? `format: ${quote(v.format)}` : '',
    v.kind === 'text' ? textTests(v, 'swift') : '',
  ].filter(Boolean).join(', ')
  switch (v.kind) {
    case 'object':
    case 'variant':
    case 'brand': {
      const check = v.kind === 'brand' ? '{ _ in [] }' : '{ $0.validate() }'
      return `MofuRule<${v.name}>(check: ${check}${codecs ? ', read: ' + v.name + '.read' : ''})`
    }
    case 'int64':
    case 'uint64':
    case 'bigInteger': {
      const bound = (n?: string) => n === undefined ? 'nil' : v.kind === 'bigInteger'
        ? `MofuBigInteger(unchecked: ${quote(n)})` : n
      const call = v.kind === 'bigInteger' ? 'bigInteger(' : `wide(${typeName(v)}.self, range: "${v.kind}.range", `
      return `MofuRules.${call}min: ${bound(v.minimum)}, max: ${bound(v.maximum)})`
    }
    case 'instant': return `MofuRules.exact(${typeName(v)}.init(_:))`
    case 'decimal': {
      const base = `MofuRules.exact(${typeName(v)}.init(_:))`
      if (!boundedDecimal(v)) return base
      const bound = (s?: string) => s === undefined ? 'nil' : decimalBound(s)
      return `${base} { mofuDecimalBounds($0.unscaled, min: ${bound(v.minimum)}, max: ${bound(v.maximum)}) }`
    }
    case 'enum': return `MofuRules.enumeration(${v.name}.self)`
    case 'bytes':
    case 'text':
    case 'integer':
    case 'number':
    case 'boolean': return `MofuRules.${v.kind}(${args})`
    case 'array': return `${rule(v.items, codecs)}.array(${args})`
    case 'nullable':
    case 'optional':
    case 'presence': return `${rule(v.inner, codecs)}.${v.kind}()`
  }
}

function literal(type: Value, value: Scalar): string {
  if (value === null) return 'nil'
  if (type.kind === 'nullable') return literal(type.inner, value)
  if (typeof value !== 'string') return String(value)
  switch (type.kind) {
    case 'int64':
    case 'uint64': return value
    case 'bigInteger': return `MofuBigInteger(unchecked: ${quote(value)})`
    case 'decimal': return `${decimalName(type)}(coefficient: ${quote(decimalDigits(value))})`
    case 'instant': {
      const { seconds, nanos } = instantParts(value)
      return `MofuInstant(constantSeconds: ${seconds}, nanoseconds: ${nanos})`
    }
    case 'enum': return type.name + '.' + id(enumMember(value))
    default: return stringLiteral(value, 'swift')
  }
}

function defaults(model: NativeObject) {
  const entries = model.fields.flatMap(f => f.fallback === undefined ? [] :
    [`public static let ${id(f.name)}: ${typeName(f.type)} = ${literal(f.type, f.fallback)}`])
  return entries.length && `public enum ${model.defaultsName} {
${indent(entries.join('\n'))}
}`
}

function declarations(model: NativeObject, form?: NativeForm) {
  const { fields } = model
  const vars = fields.map(f => {
    const type = form?.textFields.has(f.name) ? 'String' : typeName(f.type)
    return `public var ${property(f.name)}: ${type}`
  })
  const params = fields.map(f => {
    const fallback = form?.textFields.has(f.name) && f.type.kind === 'optional' ? ' = ""'
      : f.fallback !== undefined ? ` = ${model.name}.${model.defaultsName}.${id(f.name)}`
      : f.type.kind === 'optional' ? ' = nil' : f.type.kind === 'presence' ? ' = .missing' : ''
    const type = form?.textFields.has(f.name) ? 'String' : typeName(f.type)
    return `${id(f.name)}: ${type}${fallback}`
  })
  const init = fields.map(f => `self.${property(f.name)} = ${id(f.name)}`)
  const args = params.join(', ').length > 86 ? '\n' + indent(params.join(',\n')) + '\n' : params.join(', ')
  const from = form ? `\n\npublic init(_ value: ${form.model.name}) {
${indent(fields.map(f => {
    const ref = `value.${property(f.name)}`
    const value = !form.textFields.has(f.name) ? ref
      : control(f).blank ? ref + '.map { $0.description } ?? ""' : ref + '.description'
    return `self.${property(f.name)} = ${value}`
  }).join('\n'))}
}` : ''
  return `${vars.join('\n')}

public init(${args}) {
${indent(init.join('\n'))}
}${from}`
}

function fieldsFor(model: NativeObject, codecs: boolean, form?: NativeForm) {
  const properties = model.fields.map(f => {
    let expr: string
    if (form) {
      const field = `${model.name}.Fields.${property(f.name)}`
      if (form.textFields.has(f.name)) {
        const { kind, blank } = control(f)
        const parse = kind === 'instant' || kind === 'decimal' ? typeName(core(f.type)) : 'MofuControls.' + kind
        expr = `MofuControl(
    property: ${field},
    convert: { (text: String) throws(MofuValidationError) -> ${typeName(f.type)} in try ${parse}(text) },
    blank: ${blank ? '.some(nil)' : 'nil'}
)`
      } else expr = field
    } else {
      const same = equality(f.type, 'swift')
      expr = `MofuProperty(${quote(f.name)}, ${rule(f.type, codecs)}${same ? ', same: ' + same : ''})`
    }
    return `public static let ${property(f.name)} = ${expr}`
  })
  return `public enum Fields {
${indent(properties.join('\n'))}
}`
}

function comparisons(model: NativeObject) {
  if (!model.checks.length) return ''
  const params = model.operands.map(i => `_ v${i}: ${typeName(core(model.fields[i]!.type))}?`)
  const checks = model.checks.map(({ left, right, op, format, code }) => {
    const a = model.fields[left]!, b = model.fields[right]!
    const normalize = (ref: string) => format === 'time' || format === 'dateTime'
      ? `MofuFormats.${format}Key(${ref})` : format === 'folded' ? ref + '.lowercased()'
        : format === 'decimal' ? ref + '.unscaled' : ref
    const valid = format === 'text'
      ? `${op === '!=' ? '!' : ''}a.utf8.elementsEqual(b.utf8)` : `${normalize('a')} ${op} ${normalize('b')}`
    return `if let a = v${left}, let b = v${right}, !(${valid}) {
    issues.append(MofuIssue(${quote(code)}, path: [.key(${quote(a.name)})], other: ${quote(b.name)}))
}`
  })
  return `fileprivate static func comparisons(${params.join(', ')}) -> [MofuIssue] {
    var issues: [MofuIssue] = []
${indent(checks.join('\n'))}
    return issues
}`
}

function compareCall(model: NativeObject, wire: boolean) {
  const args = model.operands.map(i => {
    const type = model.fields[i]!.type
    if (type.kind === 'presence') return `v${i}?.supplied ?? nil`
    return 'inner' in type ? `v${i} ?? nil` : `v${i}`
  })
  const call = `${model.name}.comparisons(\n${indent(args.join(',\n'))}\n)`
  return wire ? `input.append(${call})` : `issues += ${call}`
}

function applyPatch(model: NativeObject) {
  if (!model.patchOf) return ''
  const lines = patchFields(model).map(f => {
    const key = property(f.name)
    if (f.type.kind === 'presence') return `if case .value = self.${key} { updated.${key} = self.${key} }`
    const binding = f.type.kind === 'nullable' ? 'case .value(let change)' : 'let change'
    return `if ${binding} = self.${key} { updated.${key} = change }`
  })
  const name = model.patchOf.name
  return `public func applying(to current: ${name}) throws(MofuValidationError) -> ${name} {
    var updated = current
${indent(lines.join('\n'))}
    return try updated.validated()
}`
}

function diff(model: NativeObject) {
  if (!model.patchOf) return ''
  const name = model.patchOf.name
  const cases = patchFields(model).map(f => {
    const key = property(f.name)
    const value = f.type.kind === 'nullable' ? `.value(after.${key})` : `after.${key}`
    const assign = `patch.${key} = ${value}`
    const missing = f.type.kind === 'presence' ? `case .missing = after.${key}`
      : f.type.kind === 'optional' ? `after.${key} == nil` : undefined
    return missing ? `case ${quote(f.name)}:
    if ${missing} { issues.append(${name}.Fields.${key}.issue("patch.unset")) }
    else { ${assign} }` : `case ${quote(f.name)}: ${assign}`
  })
  return `public static func diff(from before: ${name}, to after: ${name}) throws(MofuValidationError) -> Self {
    _ = try before.validated()
    _ = try after.validated()
    var patch = Self()
    var issues: [MofuIssue] = []
    for key in after.changedFields(from: before) {
        switch key {
${indent(cases.join('\n'), 8)}
        default: issues.append(MofuIssue("patch.excluded", path: [.key(key)]))
        }
    }
    guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
    return patch
}`
}

function changes(model: NativeObject) {
  const checks = model.fields.map(f => {
    const name = property(f.name)
    return `if !Fields.${name}.sameValue(self.${name}, other.${name}) { keys.append(${quote(f.name)}) }`
  })
  return `public func sameValue(as other: Self) -> Bool { changedFields(from: other).isEmpty }

public func changedFields(from other: Self) -> [String] {
    var keys: [String] = []
${indent(checks.join('\n'))}
    return keys
}`
}

// Swift's synthesized equality folds canonically equivalent Unicode. Editing must retain raw spelling.
function inputEquality(form: NativeForm) {
  const checks = form.model.fields.map(f => {
    const key = property(f.name)
    if (form.textFields.has(f.name) || f.type.kind === 'text') {
      return `lhs.${key}.utf8.elementsEqual(rhs.${key}.utf8)`
    }
    const raw = `lhs.${key} == rhs.${key}`
    return equality(f.type, 'swift') ? `${raw} && Fields.${key}.sameValue(lhs.${key}, rhs.${key})` : raw
  })
  return `public static func == (lhs: Self, rhs: Self) -> Bool {
${indent(checks.join(' &&\n'))}
}`
}

function validation(model: NativeObject, form?: NativeForm) {
  const lines = ['var issues: [MofuIssue] = []']
  const binds: string[] = []
  const args = model.fields.map((f, i) => {
    const key = property(f.name)
    if (form?.textFields.has(f.name)) {
      lines.push(`let v${i} = Fields.${key}.read(self.${key}, into: &issues)`)
      binds.push('let v' + i)
      return `${label(f.name)}: v${i}`
    }
    lines.push(model.operands.includes(i)
      ? `let v${i} = Fields.${key}.checked(self.${key}, into: &issues)`
      : `issues += Fields.${key}.validate(self.${key})`)
    return `${label(f.name)}: self.${key}`
  })
  if (model.checks.length) lines.push(compareCall(model, false))
  if (!form) return `public func validate() -> [MofuIssue] {
${indent(lines.join('\n'))}
    return issues
}`
  return `private func evaluate() -> (${model.name}?, [MofuIssue]) {
${indent(lines.join('\n'))}
    guard ${['issues.isEmpty', ...binds].join(', ')} else { return (nil, issues) }
    return (${model.name}(
${indent(args.join(',\n'), 8)}
    ), [])
}

public func validate() -> [MofuIssue] { evaluate().1 }

public func changedFields(from saved: ${model.name}) -> [String]? {
    (try? validated())?.changedFields(from: saved)
}

public func validated(
    _ extra: (${model.name}) -> [MofuIssue] = { _ in [] }
) throws(MofuValidationError) -> ${model.name} {
    let (value, issues) = evaluate()
    guard let value else { throw MofuValidationError(issues: issues) }
    let local = extra(value)
    guard local.isEmpty else { throw MofuValidationError(issues: local) }
    return value
}`
}

const decoder = `public init(from decoder: any Decoder) throws {
    self = try MofuInput.decode(decoder, Self.read)
}`

// Native Int64 and UInt64 encode as numbers by default. Only integer() uses that representation.
function encoded(v: Value, ref: string): string {
  switch (v.kind) {
    case 'int64':
    case 'uint64': return `String(${ref})`
    case 'bytes': return ref + '.base64EncodedString()'
    case 'decimal':
    case 'instant':
    case 'bigInteger': return ref + '.description'
    case 'array':
    case 'nullable':
    case 'optional': {
      const inner = encoded(v.kind === 'array' ? v.items : v.inner, '$0')
      return inner === '$0' ? ref : `${ref}.map { ${inner} }`
    }
    default: return ref
  }
}

function wire(model: NativeObject) {
  const { fields } = model
  const reads = fields.map((f, i) => {
    const fallback = f.fallback === undefined ? '' : `, default: ${model.defaultsName}.${id(f.name)}`
    return `let v${i} = Fields.${property(f.name)}.read(fields${fallback})`
  })
  reads.push(`fields.checkKeys([${fields.map(f => quote(f.name)).join(', ')}])`)
  if (model.checks.length) reads.push(compareCall(model, true))
  const write = fields.map(f => {
    if (f.type.kind === 'presence') {
      return `if case .value(let value) = self.${property(f.name)} { try out.encode(${encoded(f.type.inner, 'value')}, forKey: .${id(f.name)}) }`
    }
    const fn = f.type.kind === 'optional' ? 'encodeIfPresent' : 'encode'
    return `try out.${fn}(${encoded(f.type, 'self.' + property(f.name))}, forKey: .${id(f.name)})`
  })
  return `${decoder}

fileprivate static func read(_ input: MofuInput) -> Self? {
    guard let fields = input.object() else { return nil }
${indent(reads.join('\n'))}
    guard ${fields.map((_, i) => 'let v' + i).join(', ')} else { return nil }
    return Self(
${indent(fields.map((f, i) => label(f.name) + ': v' + i).join(',\n'), 8)}
    )
}

private enum CodingKeys: String, CodingKey { case ${fields.map(f => id(f.name)).join(', ')} }

public func encode(to encoder: any Encoder) throws {
    let issues = validate()
    guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
    var out = encoder.container(keyedBy: CodingKeys.self)
${indent(write.join('\n'))}
}`
}

function variant(model: Extract<NativeModel, { kind: 'variant' }>, codecs: boolean) {
  const { name, cases, tag } = model
  const decode = cases.map(c => {
    const label = `case ${quote(c.name)} where tag.utf8.elementsEqual(${quote(c.name)}.utf8):`
    const read = c.model
      ? `return ${c.model}.read(fields.payload(tag: ${quote(tag)})).map(Self.${id(c.name)})`
      : `fields.checkKeys([${quote(tag)}])\nreturn Self.${id(c.name)}`
    return label + '\n' + indent(read)
  })
  const encode = cases.map(c => `case .${id(c.name)}${c.model ? '(let value)' : ''}:
    try out.encode(${quote(c.name)}, forKey: .${id(tag)})${c.model ? '\n    try value.encode(to: encoder)' : ''}`)
  const extra = codecs ? `\n\n${decoder}

fileprivate static func read(_ input: MofuInput) -> Self? {
    guard let fields = input.object(), let tag = fields[${quote(tag)}].text() else { return nil }
    switch tag {
${indent(decode.join('\n'))}
    default: fields[${quote(tag)}].issue("variant.tag", expected: ${quote(cases.map(c => c.name).join(', '))}); return nil
    }
}

private enum CodingKeys: String, CodingKey { case ${id(tag)} }

public func encode(to encoder: any Encoder) throws {
    var out = encoder.container(keyedBy: CodingKeys.self)
    switch self {
${indent(encode.join('\n'))}
    }
}` : ''
  return `public enum ${name}: MofuValidatable${codecs ? ', Codable' : ''} {
${indent(cases.map(c => `case ${id(c.name)}` + (c.model ? `(${c.model})` : '')).join('\n'))}

    public func sameValue(as other: Self) -> Bool {
        switch (self, other) {
${indent(cases.map(c => {
  const tag = '.' + id(c.name)
  return c.model ? `case let (${tag}(a), ${tag}(b)): a.sameValue(as: b)` : `case (${tag}, ${tag}): true`
}).join('\n'), 8)}
        default: false
        }
    }

    public func validate() -> [MofuIssue] {
        switch self {
${indent(cases.map(c => `case .${id(c.name)}` + (c.model ? '(let value): value.validate()' : ': []')).join('\n'), 8)}
        }
    }${indent(extra)}
}`
}

export function swift(model: NativeModel, { codecs, ordering }: BackendOptions): string {
  const conformance = codecs ? ', Codable' : ''
  switch (model.kind) {
    case 'enum': {
      const extra = codecs ? `\n\n    public init(from decoder: any Decoder) throws {
        self = try MofuInput.decode(decoder) { $0.enumeration(Self.self) }
    }` : ''
      return `public enum ${model.name}: String, CaseIterable, Sendable${conformance} {
    case ${model.values.map(s => s === enumMember(s) ? id(s) : id(enumMember(s)) + ' = ' + quote(s)).join(', ')}${extra}
}`
    }
    case 'variant': return variant(model, codecs)
    case 'brand': {
      const scalarIdentity = model.rule.format ? '' : `

    public static func == (a: Self, b: Self) -> Bool {
        a.rawValue.utf8.elementsEqual(b.rawValue.utf8)
    }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(rawValue.utf8.count)
        for byte in rawValue.utf8 { hasher.combine(byte) }
    }`
      const normalize = canonical(model.rule.format, 'swift')
      const extra = codecs ? `\n\n${decoder}

fileprivate static func read(_ input: MofuInput) -> Self? {
    rule.read(input).map { Self(unchecked: $0) }
}

private init(unchecked: String) { self.rawValue = unchecked${normalize} }

public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    try container.encode(rawValue)
}` : ''
      return `public struct ${model.name}: Hashable, Sendable${conformance} {
    public let rawValue: String
    private static let rule = ${rule(model.rule, codecs)}

    public static func validate(_ rawValue: String) -> [MofuIssue] { rule.check(rawValue) }

    public init(_ rawValue: String) throws(MofuValidationError) {
        let issues = Self.validate(rawValue)
        guard issues.isEmpty else { throw MofuValidationError(issues: issues) }
        self.rawValue = rawValue${normalize}
    }${scalarIdentity}${indent(extra)}
}`
    }
    case 'object':
    case 'form': {
      const form = model.kind === 'form' ? model : undefined
      const base = model.kind === 'form' ? model.model : model
      const body = [
        declarations(base, form), !form && defaults(base), fieldsFor(base, codecs, form), validation(base, form), form && inputEquality(form),
        !form && changes(base), !form && ordering && comparators(base, 'swift', property),
        !form && applyPatch(base), !form && diff(base), !form && comparisons(base), !form && codecs && wire(base),
      ].filter(Boolean).join('\n\n')
      return `public struct ${model.name}: ${form ? 'MofuDraft' : 'MofuValidatable' + conformance} {
${indent(body)}
}`
    }
  }
}
