import type { Operator, Scalar } from '@mofustack/schema/ir'
import { DefinitionError } from '@mofustack/schema'
import { version } from '../version.js'
import {
  bounds, checkOrdering, control, core, enumMember, header, indent, patchFields, quote, snakeCase, sortable, stringLiteral, upperFirst,
  type BackendOptions, type NativeField, type NativeForm, type NativeModel, type NativeObject, type Value,
} from './model.js'

const keywords = new Set(('as break class continue do else false for fun if in interface is null object ' +
  'package return super this throw true try typealias typeof val var when while').split(' '))
const id = (name: string) => keywords.has(name) ? '\u0060' + name + '\u0060' : name
const decimalName = (rule: { precision: number; scale: number }) => `MofuDecimal${rule.precision}x${rule.scale}`

function typeName(v: Value): string {
  switch (v.kind) {
    case 'text': return 'String'
    case 'number': return 'Double'
    case 'integer':
    case 'int64': return 'Long'
    case 'uint64': return 'ULong'
    case 'bigInteger': return 'java.math.BigInteger'
    case 'decimal': return decimalName(v)
    case 'instant': return 'MofuInstant'
    case 'bytes': return 'MofuBytes'
    case 'boolean': return 'Boolean'
    case 'variant':
    case 'brand':
    case 'enum':
    case 'object': return v.name
    case 'array': return `List<${typeName(v.items)}>`
    case 'nullable':
    case 'optional': return typeName(v.inner) + '?'
    case 'presence': return `MofuField<${typeName(v.inner)}>`
  }
}

/** Spell a call on one line if it fits, and with one argument on each line otherwise. */
function call(name: string, args: string[]) {
  const inline = `${name}(${args.join(', ')})`
  return inline.length <= 100 ? inline : `${name}(\n${indent(args.map(arg => arg + ',').join('\n'))}\n)`
}

function number(kind: Value['kind'], value: number | string) {
  const text = String(value)
  if (kind === 'number') return /[.e]/.test(text) ? text : text + '.0'
  if (kind === 'uint64') return text + 'u'
  // Kotlin reads the sign after the digits, which alone are one too many for a Long.
  return text === '-9223372036854775808' ? 'Long.MIN_VALUE' : text
}

const constant = (name: string) => snakeCase(name).toUpperCase()

/** Spell a rule with the functions of the shared library, in the words of the schema. */
function rule(v: Value): string {
  const limits = bounds(v).flatMap((n, i) => n === undefined ? []
    : [`${i ? 'max' : 'min'} = ${v.kind === 'bigInteger' || v.kind === 'decimal' ? quote(String(n)) : number(v.kind, n)}`])
  switch (v.kind) {
    case 'text': {
      if (v.emoji) return `MofuRules.emoji(${v.emoji.allowUnqualified ? 'allowUnqualified = true' : ''})`
      const tests = (v.tests ?? []).map(t => `MofuTextTest.${t.op}(${t.op === 'trimmed' ? '' : stringLiteral(t.value, 'kotlin')})`)
      return call('MofuRules.text', [...limits, ...(v.format ? ['format = MofuFormat.' + constant(v.format)] : []),
        ...(tests.length ? ['tests = ' + call('listOf', tests)] : [])])
    }
    case 'decimal': return call('MofuRules.decimal', [decimalName(v), ...limits])
    case 'object':
    case 'variant':
    case 'brand':
    case 'enum': return `MofuRules.model(${v.name})`
    case 'array': return `${rule(v.items)}.array(${limits.join(', ')})`
    case 'nullable':
    case 'optional':
    case 'presence': return `${rule(v.inner)}.${v.kind}()`
    default: return `MofuRules.${v.kind}(${limits.join(', ')})`
  }
}

const enumName = (s: string) => constant(enumMember(s))

function literal(type: Value, value: Scalar): string {
  if (value === null) return 'null'
  if (type.kind === 'nullable') return literal(type.inner, value)
  if (typeof value === 'number') return number(type.kind, value)
  if (typeof value === 'boolean') return String(value)
  switch (type.kind) {
    case 'int64':
    case 'uint64': return number(type.kind, value)
    case 'bigInteger': return `java.math.BigInteger(${quote(value)})`
    case 'decimal':
    case 'instant': return `${typeName(type)}.parse(${quote(value)}).getOrThrow()`
    case 'enum': return type.name + '.' + enumName(value)
    default: return stringLiteral(value, 'kotlin')
  }
}

const block = (head: string, lines: string[]) => `${head} {\n${indent(lines.join('\n'))}\n}`
const members = (head: string, parts: string[]) => block(head, [parts.join('\n\n')])

// The overridden functions have parameters with these names. Field names never contain an underscore.
const local = (f: NativeField) => f.name === 'fields' || f.name === 'draft' ? f.name + '_' : id(f.name)

function parameters(model: NativeObject, form?: NativeForm) {
  return indent(model.fields.map(f => {
    const typed = form?.textFields.has(f.name)
    const fallback = typed && f.type.kind === 'optional' ? ' = ""'
      : f.fallback !== undefined ? ` = ${model.name}.${model.defaultsName}.${id(f.name)}`
      : f.type.kind === 'optional' ? ' = null' : f.type.kind === 'presence' ? ' = MofuField.Missing' : ''
    return `val ${id(f.name)}: ${typed ? 'String' : typeName(f.type)}${fallback},`
  }).join('\n'))
}

const operators = { '<': 'LT', '<=': 'LTE', '>': 'GT', '>=': 'GTE', '==': 'EQ', '!=': 'NE' } satisfies Record<Operator, string>

/** One call for each comparison. `value` tells where the checked field is at that point. */
function comparisons(model: NativeObject, target: string, value: (f: NativeField) => string, owner = '') {
  return model.checks.map(({ left, op, right }) => {
    const operand = (i: number) => {
      const f = model.fields[i]!
      return `${owner}Fields.${id(f.name)}, ${value(f)}`
    }
    return call(target + '.compare', [operand(left), 'MofuOperator.' + operators[op], operand(right)])
  })
}

/** Construct a model from local variables. Reading returns null for a broken field, and nullable fields can hold it. */
function construct(name: string, fields: readonly NativeField[], value: (f: NativeField) => string) {
  return call(name, fields.map(f => `${id(f.name)} = ${value(f)}`))
}

const present = (f: NativeField) => local(f) + (f.type.kind === 'nullable' || f.type.kind === 'optional' ? '' : '!!')

// The serialization plugin finds the companion through this annotation. Without the plugin, a lookup
// by type fails with instructions instead of writing the Kotlin constant names of an enum.
const serializable = (name: string, codecs: boolean) => codecs ? `@Serializable(with = ${name}.Companion::class)\n` : ''

/** How the shared library gets from a value to its companion. Apps do not see it. */
const hook = '@MofuCodegenApi\noverride val mofuType get() = Companion'
const toJson = 'fun toJson(): JsonObject = Companion.toJson(this)'

function object(model: NativeObject, { codecs, ordering }: BackendOptions) {
  const { name, fields, patchOf: target } = model
  const parts: string[] = []
  const defaults = fields.flatMap(f => f.fallback === undefined ? [] :
    [`val ${id(f.name)}: ${typeName(f.type)} = ${literal(f.type, f.fallback)}`])
  if (defaults.length) parts.push(block(`object ${model.defaultsName}`, defaults))
  parts.push(block('object Fields', fields.map(f => `val ${id(f.name)} = ${call('MofuProperty', [quote(f.name), rule(f.type)])}`)))
  const sorted = ordering ? fields.filter(f => sortable(f.type)) : []
  if (sorted.length) parts.push(block('object OrderBy', sorted.map(f =>
    `val ${id(f.name)} = Fields.${id(f.name)}.comparator(${name}::${id(f.name)})`)))
  parts.push(hook + (codecs ? '\n\n' + toJson : ''))

  const type = [block(`override fun visit(value: ${name}, other: ${name}, fields: MofuVisitor)`,
    fields.map(f => `fields.add(Fields.${id(f.name)}, value.${id(f.name)}, other.${id(f.name)})`))]
  if (model.checks.length) type.push(block(`override fun relate(value: ${name}, fields: MofuCollector)`,
    comparisons(model, 'fields', f => 'value.' + id(f.name))))
  if (codecs) {
    type.push(block(`override fun read(fields: MofuReader): ${name}?`, [
      ...fields.map(f => `val ${local(f)} = fields.read(Fields.${id(f.name)}${
        f.fallback === undefined ? '' : `, default = ${model.defaultsName}.${id(f.name)}`})`),
      ...comparisons(model, 'fields', local),
      'if (fields.failed) return null',
      'return ' + construct(name, fields, present),
    ]))
  }
  if (target) {
    const changes = patchFields(model)
    type.push(
      `override fun merge(patch: ${name}, saved: ${target.name}) = ` + construct('saved.copy', changes, f => {
        const change = 'patch.' + id(f.name), saved = 'saved.' + id(f.name)
        return f.type.kind === 'presence' ? `${change}.orField(${saved})`
          : f.type.kind === 'nullable' ? `${change}.or(${saved})` : `${change} ?: ${saved}`
      }),
      `override fun take(saved: ${target.name}, fields: MofuChanges) = ` + construct(name, changes, f => {
        const kind = f.type.kind === 'presence' || f.type.kind === 'nullable' || f.type.kind === 'optional' ? f.type.kind : 'required'
        return `fields.${kind}(${quote(f.name)}, saved.${id(f.name)})`
      }))
  }
  const base = target ? `MofuPatchType<${name}, ${target.name}>()` : `MofuObjectType<${name}>()`
  parts.push(members(`companion object : ${base}${codecs ? `, MofuModelCodec<${name}>` : ''}`, type))
  return members(`${serializable(name, codecs)}data class ${name}(\n${parameters(model)}\n) : ${
    target ? `MofuPatch<${name}, ${target.name}>` : `MofuObject<${name}>`}`, parts)
}

function form(form: NativeForm) {
  const { name, model, textFields } = form
  const { fields } = model
  const typed = (f: NativeField) => textFields.has(f.name)
  const collect = block(`override fun collect(draft: ${name}, fields: MofuCollector): ${model.name}?`, [
    ...fields.map(f => {
      const args = `Fields.${id(f.name)}, draft.${id(f.name)}`
      return typed(f) ? `val ${local(f)} = fields.read(${args})` : `fields.check(${args})`
    }),
    ...comparisons(model, 'fields', f => typed(f) ? local(f) : 'draft.' + id(f.name), model.name + '.'),
    'if (fields.failed) return null',
    'return ' + construct(model.name, fields, f => typed(f) ? present(f) : 'draft.' + id(f.name)),
  ])
  return members(`data class ${name}(\n${parameters(model, form)}\n) : MofuDraft<${model.name}>`, [
    `constructor(value: ${model.name}) : ` + construct('this', fields, f => `value.${id(f.name)}${
      !typed(f) ? '' : control(f).blank ? '?.toString().orEmpty()' : '.toString()'}`),
    block('object Fields', fields.map(f => {
      const source = `${model.name}.Fields.${id(f.name)}`
      return `val ${id(f.name)} = ${typed(f) ? `MofuControl(${source})` : source}`
    })),
    hook,
    members(`companion object : MofuFormType<${model.name}, ${name}>()`, [
      `override fun open(saved: ${model.name}) = ${name}(saved)`, collect,
    ]),
  ])
}

function variant({ name, tag, cases }: Extract<NativeModel, { kind: 'variant' }>, { codecs, kotlinPackage }: BackendOptions) {
  const taken = new Set([name, 'Companion', 'List', 'JsonObject'])
  const types = cases.map(c => {
    let type = upperFirst(c.name)
    if (type.startsWith('Mofu')) type = 'Case' + type
    while (taken.has(type)) type += 'Case'
    taken.add(type)
    return type
  })
  // A case hides a model of the same name.
  const qualified = (ref: string) => taken.has(ref) ? kotlinPackage + '.' + ref : ref
  const table = cases.map((c, i) => c.model
    ? `MofuCase.model(${quote(c.name)}, ${qualified(c.model)}, ::${types[i]}) { (it as? ${types[i]})?.value },`
    : `MofuCase.empty(${quote(c.name)}, ${types[i]}),`)
  return members(`${serializable(name, codecs)}sealed interface ${name} : MofuVariant<${name}>`, [
    cases.map((c, i) => c.model
      ? `data class ${types[i]}(val value: ${qualified(c.model)}) : ${name}`
      : `data object ${types[i]} : ${name}`).join('\n'),
    hook + (codecs ? '\n\n' + toJson : ''),
    block(`companion object : MofuVariantType<${name}>(${quote(tag)})${codecs ? `, MofuModelCodec<${name}>` : ''}`, [
      `override fun cases(): List<MofuCase<${name}>> = listOf(\n${indent(table.join('\n'))}\n)`,
    ]),
  ])
}

function render(model: NativeModel, options: BackendOptions): string {
  const { name } = model
  const codec = options.codecs ? `, MofuCodec<${name}>` : ''
  switch (model.kind) {
    case 'object': return object(model, options)
    case 'form': return form(model)
    case 'variant': return variant(model, options)
    case 'enum': return members(`${serializable(name, options.codecs)}enum class ${name}(override val wire: String) : MofuEnum`, [
      model.values.map(s => `${enumName(s)}(${quote(s)})`).join(',\n') + ';',
      `companion object : MofuEnumType<${name}>(${quote(name)}, entries)${codec}`,
    ])
    case 'brand': return members(`${serializable(name, options.codecs)}@JvmInline
value class ${name} private constructor(override val value: String) : MofuBrand`, [
      block(`companion object : MofuBrandType<${name}>(${quote(name)}, ${rule(model.rule)})${codec}`,
        [`override fun wrap(value: String) = ${name}(value)`]),
    ])
  }
}

function decimals(models: readonly NativeModel[]) {
  const rules = new Map<string, { precision: number; scale: number }>()
  const visit = (value: Value) => {
    const v = core(value)
    if (v.kind === 'array') visit(v.items)
    if (v.kind === 'decimal') rules.set(decimalName(v), v)
  }
  for (const model of models) if (model.kind === 'object') for (const f of model.fields) visit(f.type)
  return [...rules].map(([name, { precision, scale }]) =>
    members(`/** Exact decimal with ${precision} total and ${scale} fractional digits. */
@JvmInline
value class ${name} private constructor(override val value: java.math.BigDecimal) : MofuDecimal<${name}>`, [
      'override fun toString(): String = value.toPlainString()',
      block(`companion object : MofuDecimalType<${name}>(${precision}, ${scale})`,
        [`override fun wrap(value: java.math.BigDecimal) = ${name}(value)`]),
    ]))
}

function checkPackage(name: string) {
  if (name.split('.').some(s => !/^[a-z][A-Za-z0-9_]*$/.test(s) || keywords.has(s))) {
    throw new DefinitionError('Invalid kotlinPackage. Use a package such as com.example.models.')
  }
}

export function kotlin(models: readonly NativeModel[], options: BackendOptions): Map<string, string> {
  checkPackage(options.kotlinPackage)
  checkOrdering(models, options)
  const imports = ['dev.mofustack.schema.*', 'dev.mofustack.schema.codegen.*',
    ...(options.codecs ? ['kotlinx.serialization.Serializable', 'kotlinx.serialization.json.JsonObject'] : [])]
  return new Map([['Models.kt', [`${header(`dev.mofustack:mofu-schema:${version}`)}
@file:kotlin.OptIn(MofuCodegenApi::class)

package ${options.kotlinPackage}

${imports.map(name => 'import ' + name).join('\n')}`,
  ...models.map(m => render(m, options)), ...decimals(models)].join('\n\n') + '\n']])
}
