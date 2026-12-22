import { isDeclaration, original, patchTarget } from './schema.js'
import { emojiImplementation } from './emoji.js'
import { emojiVersion } from './emoji-data.js'
import { DecimalSchema, instant, WideSchema } from './values.js'
import { checkDecimalRule } from './decimal.js'
import * as tests from './formats.js'
import { Parser } from './parser.js'
import {
  checkBounds, checkBrand, checkBrandTests, checkTextTest, type TextTest, checkCases, checkComparison, checkWide, checkTextFields, checkNumberBounds, DefinitionError,
  defaultLiteral, formats, operators, type ImmutableValue, type Comparison, type Field, type ObjectRule, type Rule, type Scalar, type TextRule,
} from './rules.js'
import { validate } from './validate.js'

export type { TextTest, Field, ObjectRule, Rule, Scalar, TextRule }
export { emojiVersion, emojiRoot, emojiData, unicodeLicense } from './emoji-data.js'
export type { EmojiRule, Format, Comparison, Operator, VariantRule, ExactRule, WideRule, WideKind, DecimalRule, BytesRule, InstantRule } from './rules.js'
export { catalog, comparisonCodes } from './messages.js'
export { jsonSchema } from './json-schema.js'

type NamedRule = Extract<Rule, { kind: 'object' | 'variant' | 'enum' }> | (TextRule & { readonly brand: string })
export interface Model {
  readonly name: string
  readonly schema: NamedRule
  readonly patchOf?: string
}

export interface TextInputDeclaration {
  readonly name: string
  readonly model: string
  readonly textFields: readonly string[]
}

export interface SchemaIR {
  readonly version: 3
  readonly models: readonly Model[]
  readonly inputs: readonly TextInputDeclaration[]
}

function fail(path: string, message: string): never {
  throw new DefinitionError(`${path} — ${message}`)
}

function record(input: unknown, path: string): Record<string, unknown> {
  if (typeof input !== 'object' || !input || Array.isArray(input)) fail(path, 'Expected an object.')
  const proto: unknown = Object.getPrototypeOf(input)
  if (proto !== null && proto !== Object.prototype) fail(path, 'Expected plain JSON data.')
  return Object.fromEntries(Object.entries(input))
}

function only(obj: Record<string, unknown>, path: string, ...keys: string[]) {
  for (const key of Object.keys(obj)) {
    if (!keys.includes(key)) fail(`${path}.${key}`, `Unsupported property. Allowed keys are ${keys.join(', ')}.`)
  }
}

function uniqueName(name: unknown, seen: Set<string>, path: string) {
  if (typeof name !== 'string' || name.length === 0) fail(path, 'Expected a nonempty name.')
  if (seen.has(name)) fail(path, `Duplicate name "${name}". Choose a unique name.`)
  seen.add(name)
  return name
}

function bounds(obj: Record<string, unknown>, path: string, a: string, b: string) {
  const min = obj[a]
  const max = obj[b]
  if (min !== undefined && typeof min !== 'number') fail(`${path}.${a}`, 'Expected a number.')
  if (max !== undefined && typeof max !== 'number') fail(`${path}.${b}`, 'Expected a number.')
  if (obj.kind === 'number') checkNumberBounds(path, min ?? -Number.MAX_VALUE, max ?? Number.MAX_VALUE)
  else checkBounds(path, min ?? (a === 'minimum' ? Number.MIN_SAFE_INTEGER : 0), max ?? Number.MAX_SAFE_INTEGER, a !== 'minimum')
  return { ...(min === undefined ? {} : { [a]: min }), ...(max === undefined ? {} : { [b]: max }) }
}

function nonempty(input: unknown, path: string) {
  if (typeof input !== 'string' || !input.length) fail(path, 'Expected a nonempty string.')
  return input
}

function choice<T extends string>(input: unknown, choices: readonly T[], path: string): T {
  const found = choices.find(v => v === input)
  if (found === undefined) fail(path, `Unsupported value. Choose from ${choices.join(', ')}.`)
  return found
}

function parseDefault(rule: Rule, raw: unknown, path: string): Scalar {
  // Reattach trusted implementations only for checking. The IR stores the canonical JSON literal.
  let check: Rule
  switch (rule.kind) {
    case 'int64':
    case 'uint64':
    case 'bigInteger': check = new WideSchema(rule).rule; break
    case 'decimal': check = new DecimalSchema(rule).rule; break
    case 'instant': check = { ...instant().rule, ...rule }; break
    case 'emoji': check = emojiImplementation(rule); break
    case 'text':
      if (rule.brand) fail(path, 'Branded IDs cannot have defaults.')
      check = rule.format ? tests.checkedText(rule, tests[rule.format]) : rule
      break
    case 'integer':
    case 'boolean':
    case 'enum':
    case 'number': check = rule; break
    default: fail(path, 'A default requires a scalar field.')
  }
  const result = validate<ImmutableValue>(check, raw, undefined, undefined, false, 'json')
  if (result.issues) fail(path, `invalid default [${result.issues[0]?.code}]. ${result.issues[0]?.message}`)
  const literal = defaultLiteral(result.value)
  if (literal !== raw) fail(path, `Use a canonical default such as ${JSON.stringify(literal)}.`)
  return literal
}

function fields(input: unknown, path: string): Field[] {
  if (!Array.isArray(input)) fail(path, 'Expected an array of fields.')
  const seen = new Set<string>()
  return input.map((entry: unknown, index): Field => {
    const at = `${path}[${index}]`
    const f = record(entry, at)
    only(f, at, 'name', 'optional', 'value', 'default')
    const name = uniqueName(f.name, seen, `${at}.name`)
    if (typeof f.optional !== 'boolean') fail(`${at}.optional`, 'Specify true or false.')
    const value = rule(f.value, `${at}.value`)
    if (Object.hasOwn(f, 'default')) {
      if (!f.optional) fail(at, 'A default requires an optional input key.')
      if (value.kind === 'ref') {
        // The graph pass checks the actual enum, including forward references.
        const d = f.default
        if (d !== null && typeof d !== 'string') fail(at, 'Expected a string or null for an enum default.')
        return { name, optional: true, value, default: d }
      }
      return { name, optional: true, value, default: parseDefault(value, f.default, at + '.' + name) }
    }
    return { name, optional: f.optional, value }
  })
}

function comparisons(input: unknown, fields: readonly Field[], path: string): Comparison[] {
  if (!Array.isArray(input)) fail(path, 'Expected an array of comparisons.')
  return input.map((value: unknown, i) => {
    const at = `${path}[${i}]`
    const obj = record(value, at)
    only(obj, at, 'field', 'op', 'other')
    const check = {
      field: nonempty(obj.field, at), op: choice(obj.op, operators, at), other: nonempty(obj.other, at),
    }
    checkComparison(fields, check, at)
    return check
  })
}

function textTests(input: unknown, path: string) {
  if (!Array.isArray(input) || !input.length) fail(path, 'Expected a nonempty array of text checks.')
  return input.map((entry, i): TextTest => {
    const at = path + '[' + i + ']'
    const data = record(entry, at)
    if (data.op === 'trimmed') {
      only(data, at, 'op')
      return { op: 'trimmed' }
    }
    only(data, at, 'op', 'value')
    const op = choice(data.op, ['startsWith', 'endsWith', 'includes'] as const, at + '.op')
    const test = { op, value: nonempty(data.value, at + '.value') }
    checkTextTest(test, at)
    return test
  })
}

function rule(input: unknown, path: string): Rule {
  const obj = record(input, path)
  const { kind, nullable } = obj
  if (nullable !== undefined && nullable !== true) fail(`${path}.nullable`, 'Use true or omit nullable.')
  const flags: { nullable?: true } = nullable ? { nullable } : {}
  const keys = (...names: string[]) => only(obj, path, 'kind', 'nullable', ...names)
  switch (kind) {
    case 'enum': {
      keys('values')
      if (!Array.isArray(obj.values)) fail(path, 'Expected an array of enum strings.')
      const values: unknown[] = Array.from(obj.values)
      checkCases(values, path)
      return { kind, ...flags, values }
    }
    case 'text': {
      keys('minLength', 'maxLength', 'format', 'brand', 'tests')
      const format = obj.format === undefined ? undefined : choice(obj.format, formats, path + '.format')
      const brand = obj.brand === undefined ? undefined : nonempty(obj.brand, path + '.brand')
      if (brand) checkBrand(brand, path + '.brand')
      const tests = obj.tests === undefined ? undefined : textTests(obj.tests, path + '.tests')
      const text: TextRule = { kind, ...flags, ...bounds(obj, path, 'minLength', 'maxLength'),
        ...(format && { format }), ...(brand && { brand }), ...(tests && { tests }) }
      if (brand) checkBrandTests(text, path)
      return text
    }
    case 'emoji': {
      keys('version', 'allowUnqualified')
      if (obj.version !== emojiVersion) fail(path, `Expected Unicode Emoji ${emojiVersion}. Review the version and regenerate.`)
      if (typeof obj.allowUnqualified !== 'boolean') fail(path, 'Specify the emoji qualification policy.')
      return { kind, ...flags, version: emojiVersion, allowUnqualified: obj.allowUnqualified }
    }
    case 'int64':
    case 'uint64':
    case 'bigInteger':
    case 'decimal': {
      keys('minimum', 'maximum', ...(kind === 'decimal' ? ['precision', 'scale'] : []))
      const minimum = obj.minimum === undefined ? undefined : nonempty(obj.minimum, path + '.minimum')
      const maximum = obj.maximum === undefined ? undefined : nonempty(obj.maximum, path + '.maximum')
      const limits = { ...(minimum && { minimum }), ...(maximum && { maximum }) }
      if (kind !== 'decimal') {
        checkWide({ kind, ...limits }, path)
        return { kind, ...flags, ...limits }
      }
      const { precision, scale } = obj
      if (typeof precision !== 'number' || typeof scale !== 'number') fail(path, 'Expected numeric precision and scale.')
      checkDecimalRule({ kind, precision, scale, ...limits }, path)
      return { kind, ...flags, precision, scale, ...limits }
    }
    case 'instant':
      keys()
      return { kind, ...flags }
    case 'bytes':
      keys('minLength', 'maxLength')
      return { kind, ...flags, ...bounds(obj, path, 'minLength', 'maxLength') }
    case 'integer':
    case 'number':
      keys('minimum', 'maximum')
      return { kind, ...flags, ...bounds(obj, path, 'minimum', 'maximum') }
    case 'boolean':
      keys()
      return { kind, ...flags }
    case 'object': {
      keys('fields', 'checks')
      const entries = fields(obj.fields, path + '.fields')
      const checks = obj.checks === undefined ? [] : comparisons(obj.checks, entries, path + '.checks')
      return { kind, ...flags, fields: entries, ...(checks.length && { checks }) }
    }
    case 'ref':
      keys('name')
      return { kind, ...flags, name: nonempty(obj.name, path + '.name') }
    case 'variant': {
      keys('tag', 'cases')
      const tag = nonempty(obj.tag, path + '.tag')
      if (!Array.isArray(obj.cases) || obj.cases.length < 2) fail(path, 'Expected at least two tagged alternatives.')
      const seen = new Set<string>()
      const cases = obj.cases.map((entry: unknown, i) => {
        const at = `${path}.cases[${i}]`
        const c = record(entry, at)
        only(c, at, 'name', 'value')
        const name = uniqueName(c.name, seen, at)
        const value = rule(c.value, at + '.value')
        if (value.nullable || (value.kind !== 'object' && value.kind !== 'ref')) fail(at, 'Expected a non-nullable object case.')
        return { name, value }
      })
      return { kind, ...flags, tag, cases }
    }
    case 'array':
      keys('items', 'minItems', 'maxItems')
      return { kind, ...flags, items: rule(obj.items, `${path}.items`), ...bounds(obj, path, 'minItems', 'maxItems') }
    default:
      fail(`${path}.kind`, 'Unsupported kind. Regenerate with a compatible Mofu version.')
  }
}

function named(input: unknown, name: string): NamedRule {
  const schema = rule(input, name)
  if (!schema.nullable) {
    if (schema.kind === 'object' || schema.kind === 'enum' || schema.kind === 'variant') return schema
    if (schema.kind === 'text' && schema.brand === name) return { ...schema, brand: name }
  }
  return fail(name, 'Export an object, variant, enum or matching branded text schema. Model roots must be non-nullable.')
}

// Separate graph validation allows forward references while rejecting unrepresentable recursion.
function checkGraph(models: Map<string, NamedRule>) {
  const active = new Set<string>()
  const complete = new Set<string>()
  const brands = new Map<string, string>()
  function visit(r: Rule, path: string): Rule {
    switch (r.kind) {
      case 'ref': {
        const target = models.get(r.name)
        if (!target) fail(path, `Unknown reference "${r.name}". Export that model.`)
        resolve(r.name, target)
        return target
      }
      case 'array': visit(r.items, path + '[]'); break
      case 'object':
        for (const field of r.fields) {
          const at = path + '.' + field.name
          const target = visit(field.value, at)
          if (field.default !== undefined && field.value.kind === 'ref') {
            if (target.kind !== 'enum') fail(at, 'Only enum references can have defaults.')
            parseDefault({ ...target, ...(field.value.nullable && { nullable: true }) }, field.default, at)
          }
        }
        break
      case 'variant':
        for (const branch of r.cases) {
          const at = path + '.' + branch.name
          const target = visit(branch.value, at)
          if (target.kind !== 'object' || target.fields.some(f => f.name === r.tag)) {
            fail(at, `A variant needs an object without a "${r.tag}" field.`)
          }
        }
        break
      case 'text':
        if (r.brand) {
          const shape = JSON.stringify([r.minLength, r.maxLength, r.format, r.tests])
          const other = brands.get(r.brand)
          const existing = models.get(r.brand)
          if ((other !== undefined && other !== shape) || (existing && existing.kind !== 'text')) {
            fail(path, `Conflicting definitions of "${r.brand}". Reuse one brand declaration.`)
          }
          brands.set(r.brand, shape)
        }
    }
    return r
  }
  function resolve(name: string, schema: NamedRule) {
    if (complete.has(name)) return
    if (active.has(name)) fail(name, `Cyclic model references are unsupported (${[...active, name].join(' → ')}).`)
    active.add(name)
    visit(schema, name)
    active.delete(name)
    complete.add(name)
  }
  for (const [name, schema] of models) resolve(name, schema)
}

// A patch may only drop fields and defaults. Otherwise a typed merge would be unsound.
function checkPatches(models: readonly Model[]) {
  const byName = new Map(models.map(m => [m.name, m]))
  for (const { name, schema, patchOf } of models) {
    if (!patchOf) continue
    const base = byName.get(patchOf)
    if (base?.schema.kind !== 'object' || base.patchOf || schema.kind !== 'object') {
      fail(name + '.patchOf', 'Expected a reference to an unpatched object model.')
    }
    const keys = new Set(schema.fields.map(f => f.name))
    const expected = base.schema.fields.filter(f => keys.has(f.name))
      .map(f => ({ name: f.name, optional: true, value: f.value }))
    const checks = (base.schema.checks ?? []).filter(c => keys.has(c.field) && keys.has(c.other))
    if (JSON.stringify(schema.fields) !== JSON.stringify(expected) ||
        JSON.stringify(schema.checks ?? []) !== JSON.stringify(checks)) {
      fail(name + '.patchOf', `Patch fields must match ${patchOf} in declaration order, be optional and have no defaults.`)
    }
  }
}

function byName(a: { name: string }, b: { name: string }) {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

/** Check decoded IR, normalize key order and preserve declaration order within each model. */
export function parseIR(input: unknown): SchemaIR {
  const root = record(input, 'IR')
  if (root.version !== 3) fail('IR.version', 'Only version 3 is supported. Regenerate your schema or upgrade Mofu.')
  only(root, 'IR', 'version', 'models', 'inputs')
  if (!Array.isArray(root.models) || !root.models.length) fail('IR.models', 'Export at least one named schema.')
  const seen = new Set<string>()
  const models = root.models.map((value: unknown, i): Model => {
    const at = `IR.models[${i}]`
    const model = record(value, at)
    only(model, at, 'name', 'schema', 'patchOf')
    const name = uniqueName(model.name, seen, `${at}.name`)
    const patchOf = model.patchOf === undefined ? undefined : nonempty(model.patchOf, at + '.patchOf')
    return { name, schema: named(model.schema, name), ...(patchOf && { patchOf }) }
  }).sort(byName)
  const index = new Map(models.map(m => [m.name, m.schema]))
  checkGraph(index)
  checkPatches(models)
  const declarations = root.inputs === undefined ? [] : root.inputs
  if (!Array.isArray(declarations)) fail('IR.inputs', 'Expected an array.')
  const inputs = declarations.map((input: unknown, i): TextInputDeclaration => {
    const at = `IR.inputs[${i}]`
    const f = record(input, at)
    only(f, at, 'name', 'model', 'textFields')
    const name = uniqueName(f.name, seen, at + '.name')
    const model = nonempty(f.model, at + '.model')
    const target = index.get(model)
    if (!target || target.kind !== 'object') fail(at, 'An input must refer to an object model.')
    if (!Array.isArray(f.textFields)) fail(at, 'Expected an array of field names.')
    const textFields = f.textFields.map((k: unknown) => nonempty(k, at + '.textFields'))
    checkTextFields(target.fields, textFields, at)
    return { name, model, textFields }
  }).sort(byName)
  return { version: 3, models, inputs }
}

export function toIR(declarations: Record<string, unknown>): SchemaIR {
  const names = new Map<Rule, string>()
  const editors: [string, { model: { rule: ObjectRule }; textFields: readonly string[] }][] = []
  for (const [name, schema] of Object.entries(declarations)) {
    if (name === 'default') fail(name, 'Use a named export such as export const Profile = object({ … }).')
    if (isDeclaration(schema, 'input')) {
      editors.push([name, schema])
    } else if (isDeclaration(schema, 'schema')) {
      if (names.has(schema.rule)) fail(name, 'Export each model under one name.')
      names.set(schema.rule, name)
    } else if (isDeclaration(schema, 'output')) {
      fail(name, 'Export the model itself. Use .output when reading saved values in your application.')
    } else if (schema instanceof Parser) {
      fail(name, 'refine(), codec() and decoders are local to the application. Export the portable schema before applying conversions.')
    } else {
      fail(name, 'Use a named export such as export const Profile = object({ … }). Keep helpers private.')
    }
  }
  function lower(r: Rule, root = false): unknown {
    const ref = names.get(original(r))
    if (!root && ref) return { kind: 'ref', name: ref, ...(r.nullable && { nullable: true }) }
    switch (r.kind) {
      case 'object': return { ...r, fields: r.fields.map(f => ({ ...f, value: lower(f.value) })) }
      case 'array': return { ...r, items: lower(r.items) }
      case 'variant': return { ...r, cases: r.cases.map(c => ({ ...c, value: lower(c.value) })) }
      default: return r
    }
  }
  const models = Array.from(names, ([rule, name]) => {
    const base = patchTarget(rule)
    const patchOf = base && names.get(base)
    return { name, schema: lower(rule, true), ...(patchOf && { patchOf }) }
  })
  const inputs = editors.map(([name, input]) => ({
    name, model: names.get(input.model.rule) ?? fail(name, 'Export the input’s object model too.'), textFields: input.textFields,
  }))
  return parseIR({ version: 3, models, inputs })
}
