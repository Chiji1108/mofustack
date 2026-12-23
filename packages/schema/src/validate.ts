import { DefinitionError, type Rule, type Field, type ObjectRule, type Comparison } from './rules.js'
import { coefficient } from './decimal.js'
import { readExact } from './exact.js'
import { comparable, isTrimmed, numericText, validFormat } from './formats.js'
import { comparisonCodes, defaultMessage, type BuiltinCode, type Issue } from './messages.js'

export class ValidationError extends Error {
  override name = 'ValidationError'
  readonly issues: readonly Issue[]

  constructor(issues: readonly Issue[]) {
    super(issues.map(issue => {
      const path = issue.path.map(key => typeof key === 'string' && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)
        ? `.${key}` : `[${JSON.stringify(key)}]`).join('')
      return `$${path} [${issue.code}] ${issue.message}`
    }).join('\n'))
    this.issues = issues
  }
}

export type Result<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly error: ValidationError }

export type StandardResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly Issue[] }

type Path = (string | number)[]
type Mode = 'domain' | 'json' | 'output' | 'jsonOutput'

function report(issues: Issue[], path: Path, code: BuiltinCode, limit?: number | string, other?: string, expected?: string) {
  const data = { path: path.slice(), code, message: defaultMessage(code, limit, other, expected) }
  if (typeof limit === 'string') issues.push({ ...data, exactLimit: limit })
  else if (limit !== undefined) issues.push({ ...data, limit })
  else if (other !== undefined) issues.push({ ...data, other })
  else if (expected !== undefined) issues.push({ ...data, expected })
  else issues.push(data)
}

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype
}

const keys = new WeakMap<readonly Field[], Set<string>>()

function declared(fields: readonly Field[]) {
  let names = keys.get(fields)
  if (!names) {
    names = new Set(fields.map(f => f.name))
    keys.set(fields, names)
  }
  return names
}

// Patch fields use the model's rules. Check the writable keys before merging, then validate
// the complete state once so comparisons with unchanged fields run alongside other errors.
export function validatePatch<T>(model: ObjectRule, patch: ObjectRule, current: object, changes: unknown): StandardResult<T> {
  if (!record(changes)) return validate(patch, changes)
  const writable = declared(patch.fields)
  for (const key of Object.keys(changes)) {
    if (!writable.has(key)) return validate(patch, changes)
  }
  if (!record(current)) return validate(model, current, undefined, undefined, false, 'output')
  // Unchanged values already belong to a complete record. A newly supplied object is fresh input
  // and may still use its own defaults. Only the final record participates in cross-field checks.
  const issues: Issue[] = []
  const value = parseObject(model, { ...current, ...changes }, [], issues, 'output', undefined, undefined, changes)
  return issues.length ? { issues } : { value: value as T }
}

function matches(a: string | number | bigint, op: Comparison['op'], b: string | number | bigint) {
  switch (op) {
    case '==': return a === b
    case '!=': return a !== b
    case '<': return a < b
    case '<=': return a <= b
    case '>': return a > b
    case '>=': return a >= b
  }
}

function operand(rule: ObjectRule, output: Record<string, unknown>, key: string) {
  if (!Object.hasOwn(output, key)) return
  const value = output[key]
  if (typeof value === 'number' || typeof value === 'bigint') return value
  if (typeof value === 'string') {
    const field = rule.fields.find(f => f.name === key)?.value
    if (field?.kind === 'decimal') return coefficient(value)
    return comparable(value, field?.kind === 'text' ? field.format : undefined)
  }
  return undefined
}

// Defaults are immutable and were checked when declared. Only wide integers need a wire-to-domain step.
function fallback(field: Field) {
  const kind = field.value.kind
  return typeof field.default === 'string' && (kind === 'int64' || kind === 'uint64' || kind === 'bigInteger')
    ? BigInt(field.default) : field.default
}

function parseObject(
  rule: ObjectRule, value: Record<string, unknown>, path: Path, issues: Issue[],
  mode: Mode, textFields?: ReadonlySet<string>, tag?: string, changes?: Record<string, unknown>,
) {
  const output: Record<string, unknown> = {}
  let invalid: Set<string> | undefined
  for (const field of rule.fields) {
    const { name } = field
    const present = Object.hasOwn(value, name)
    const fromText = textFields?.has(name)
    if (fromText && field.optional && present && value[name] === '') continue
    path.push(name)
    const before = issues.length
    if (present || (field.default !== undefined && (mode === 'domain' || mode === 'json'))) {
      const fieldMode = changes && Object.hasOwn(changes, name) ? 'domain' : mode
      const parsed = present ? visit(field.value, value[name], path, issues, fieldMode, fromText) : fallback(field)
      if (name === '__proto__') {
        Object.defineProperty(output, name, { value: parsed, writable: true, enumerable: true, configurable: true })
      } else {
        output[name] = parsed
      }
    } else if (!field.optional || field.default !== undefined) {
      report(issues, path, 'required')
    }
    if (rule.checks && before !== issues.length) (invalid ??= new Set()).add(name)
    path.pop()
  }
  const names = declared(rule.fields)
  let extra: string[] | undefined
  for (const key in value) {
    if (key !== tag && !names.has(key) && Object.hasOwn(value, key)) (extra ??= []).push(key)
  }
  if (extra) for (const key of extra.sort()) report(issues, [...path, key], 'unknown_key')

  for (const { field, op, other } of rule.checks ?? []) {
    if (invalid?.has(field) || invalid?.has(other)) continue
    const a = operand(rule, output, field), b = operand(rule, output, other)
    if (a !== undefined && b !== undefined && !matches(a, op, b)) {
      report(issues, [...path, field], comparisonCodes[op], undefined, other)
    }
  }
  return output
}

function visit(rule: Rule, input: unknown, path: Path, issues: Issue[], mode: Mode, fromText = false): unknown {
  if (input === null) {
    if (fromText || !rule.nullable) report(issues, path, 'not_nullable')
    return null
  }
  let value = input
  if (fromText) {
    if (typeof input !== 'string') return report(issues, path, 'type.text')
    if (!input.length) return rule.nullable ? null : report(issues, path, 'required')
    if (rule.kind === 'integer' || rule.kind === 'number') {
      const parsed = numericText(input, rule.kind)
      if (parsed === undefined) return report(issues, path, `type.${rule.kind}`)
      if (rule.kind === 'integer' && !Number.isSafeInteger(parsed)) return report(issues, path, 'integer.unsafe')
      value = parsed
    } else if (rule.kind === 'int64' || rule.kind === 'uint64' || rule.kind === 'bigInteger') {
      // Leading zeros are useful in editable fields. The wire format remains strict.
      if (!/^-?[0-9]+$/.test(input)) return report(issues, path, 'integer.syntax')
      const digits = input.replace(/^-?0*/, '')
      value = digits ? (input.startsWith('-') ? '-' : '') + digits : '0'
    }
  }
  switch (rule.kind) {
    case 'int64':
    case 'uint64':
    case 'bigInteger':
    case 'emoji':
    case 'decimal':
    case 'instant':
    case 'bytes': {
      const result = readExact(rule, value, fromText || mode === 'json' || mode === 'jsonOutput')
      if ('code' in result) return report(issues, path, result.code, result.limit)
      return result.value
    }
    case 'ref':
      throw new DefinitionError('Unresolved model reference. Validate with the original schema.')
    case 'object':
      if (!record(value)) return report(issues, path, 'type.object')
      return parseObject(rule, value, path, issues, mode)
    case 'variant': {
      if (!record(value)) return report(issues, path, 'type.object')
      const tag = rule.tag
      if (!Object.hasOwn(value, tag)) return report(issues, [...path, tag], 'required')
      const label = value[tag]
      if (label === null) return report(issues, [...path, tag], 'not_nullable')
      if (typeof label !== 'string') return report(issues, [...path, tag], 'type.text')
      const branch = rule.cases.find(c => c.name === label)
      if (!branch || branch.value.kind !== 'object') {
        return report(issues, [...path, tag], 'variant.tag', undefined, undefined, rule.cases.map(c => c.name).join(', '))
      }
      return { [tag]: label, ...parseObject(branch.value, value, path, issues, mode, undefined, tag) }
    }
    case 'enum':
      if (typeof value !== 'string') return report(issues, path, 'type.text')
      if (!rule.values.includes(value)) report(issues, path, 'enum.value', undefined, undefined, rule.values.join(', '))
      return value
    case 'text': {
      if (typeof value !== 'string') return report(issues, path, 'type.text')
      if (/[\ud800-\udfff]/u.test(value)) return report(issues, path, 'text.unicode')
      if (rule.minLength !== undefined || rule.maxLength !== undefined) {
        let length = 0
        for (const _ of value) length++
        if (rule.minLength !== undefined && length < rule.minLength) {
          return report(issues, path, 'text.minLength', rule.minLength)
        }
        if (rule.maxLength !== undefined && length > rule.maxLength) {
          return report(issues, path, 'text.maxLength', rule.maxLength)
        }
      }
      if (rule.format && !validFormat(rule, value)) return report(issues, path, `format.${rule.format}`)
      if (rule.tests) for (const t of rule.tests) {
        if (t.op === 'trimmed') {
          if (!isTrimmed(value)) return report(issues, path, 'text.trimmed')
        } else if (!value[t.op](t.value)) {
          return report(issues, path, `text.${t.op}`, undefined, undefined, t.value)
        }
      }
      return rule.brand && (rule.format === 'uuid' || rule.format === 'ulid' || rule.format === 'hostname')
        ? comparable(value, rule.format) : value
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || (rule.kind === 'integer' ? !Number.isInteger(value) : !Number.isFinite(value))) {
        return report(issues, path, `type.${rule.kind}`)
      }
      if (rule.kind === 'integer' && !Number.isSafeInteger(value)) {
        report(issues, path, 'integer.unsafe')
      } else if (rule.minimum !== undefined && value < rule.minimum) {
        report(issues, path, `${rule.kind}.minimum`, rule.minimum)
      } else if (rule.maximum !== undefined && value > rule.maximum) {
        report(issues, path, `${rule.kind}.maximum`, rule.maximum)
      }
      return value === 0 ? 0 : value
    }
    case 'boolean':
      if (typeof value !== 'boolean') return report(issues, path, 'type.boolean')
      return value
    case 'array': {
      if (!Array.isArray(value)) return report(issues, path, 'type.array')
      if (rule.minItems !== undefined && value.length < rule.minItems) {
        report(issues, path, 'array.minItems', rule.minItems)
      } else if (rule.maxItems !== undefined && value.length > rule.maxItems) {
        report(issues, path, 'array.maxItems', rule.maxItems)
      }
      const output: unknown[] = []
      for (let i = 0; i < value.length; i++) {
        path.push(i)
        output.push(visit(rule.items, value[i], path, issues, mode))
        path.pop()
      }
      return output
    }
  }
}

export function validate<T>(
  rule: Rule, value: unknown, name?: string, numericInput?: ReadonlySet<string>, optional = false, mode: Mode = 'domain',
): StandardResult<T> {
  if (optional && name !== undefined && numericInput?.has(name) && value === '') return { value: undefined as T }
  const issues: Issue[] = []
  const output = rule.kind === 'object' && numericInput && name === undefined && record(value)
    ? parseObject(rule, value, [], issues, mode, numericInput)
    : visit(rule, value, name === undefined ? [] : [name], issues, mode, name !== undefined && numericInput?.has(name))
  // The entire tree, including absent keys and any numeric text inputs, has been checked.
  return issues.length ? { issues } : { value: output as T }
}
