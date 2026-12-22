import { coefficient } from './decimal.js'
import { comparable } from './formats.js'
import { DefinitionError, type ObjectRule, type Rule, type Scalar } from './rules.js'
import { OutputParser, patchTarget, type ObjectValue, type PatchSchema, type Schema, type Shape } from './schema.js'
import { defaultMessage, type Issue } from './messages.js'
import { ValidationError } from './validate.js'
import type { Infer, Input } from './parser.js'

type Ordering = -1 | 0 | 1

function ordered(a: string | number | bigint | boolean, b: string | number | bigint | boolean): Ordering {
  return a === b ? 0 : a < b ? -1 : 1
}

// Valid scalar order is also bytewise UTF-8 order, including after U+FFFF.
function textOrder(a: string, b: string): Ordering {
  for (let i = 0; i < a.length && i < b.length;) {
    const x = a.codePointAt(i)!, y = b.codePointAt(i)!
    if (x !== y) return ordered(x, y)
    i += x > 0xffff ? 2 : 1
  }
  return ordered(a.length, b.length)
}

type SortKey<T> = {
  [K in keyof T]-?: T[K] extends Scalar | bigint | Uint8Array | undefined ? K : never
}[keyof T] & string

/** Build a comparator for already validated models. Absent keys sort before null, then values. */
export function orderBy<S extends Schema<object, unknown, ObjectRule>>(schema: S, key: SortKey<Infer<S>>) {
  const field = schema.rule.kind === 'object' && schema.rule.fields.find(f => f.name === key)
  if (!field || ['array', 'object', 'variant', 'ref'].includes(field.value.kind)) {
    throw new DefinitionError('orderBy() expects the name of a scalar field.')
  }
  const rule = field.value
  return (a: Infer<S>, b: Infer<S>): Ordering => {
    if (!Object.hasOwn(a, key)) return Object.hasOwn(b, key) ? -1 : 0
    if (!Object.hasOwn(b, key)) return 1
    return order(rule, a[key], b[key])
  }
}

function order(rule: Rule, a: unknown, b: unknown): Ordering {
  if (a === b) return 0
  if (a === null || b === null) return a === null ? -1 : 1
  if (typeof a === 'string' && typeof b === 'string') {
    if (rule.kind === 'decimal') return ordered(coefficient(a), coefficient(b))
    if (rule.kind === 'text') return textOrder(comparable(a, rule.format), comparable(b, rule.format))
    return textOrder(a, b)
  }
  if (a instanceof Uint8Array && b instanceof Uint8Array) {
    for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return ordered(a[i]!, b[i]!)
    return ordered(a.length, b.length)
  }
  if ((typeof a === 'number' && typeof b === 'number') || (typeof a === 'bigint' && typeof b === 'bigint') ||
      (typeof a === 'boolean' && typeof b === 'boolean')) return ordered(a, b)
  throw new DefinitionError('Only scalar schemas have a portable ordering. Select a field to sort.')
}

function fieldEqual(rule: Rule, key: string, a: object, b: object): boolean {
  if (Object.hasOwn(a, key) !== Object.hasOwn(b, key)) return false
  return equal(rule, Reflect.get(a, key), Reflect.get(b, key))
}

function equal(rule: Rule, a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  if (typeof a === 'object' && typeof b === 'object') {
    if (rule.kind === 'object') return rule.fields.every(f => fieldEqual(f.value, f.name, a, b))
    if (rule.kind === 'array' && Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((v, i) => equal(rule.items, v, b[i]))
    }
    if (rule.kind === 'variant') {
      const tag: unknown = Reflect.get(a, rule.tag)
      const branch = rule.cases.find(c => c.name === tag)
      return !!branch && tag === Reflect.get(b, rule.tag) && equal(branch.value, a, b)
    }
  }
  return order(rule, a, b) === 0
}

/** Compare validated meanings, independent of display spelling or object key order. */
export function sameValue<S extends Schema<unknown>>(schema: S, left: Input<S>, right: Input<S>) {
  return equal(schema.rule, schema.parse(left), schema.parse(right))
}

/** Ascending scalar order with null first. */
export function compareValues<S extends Schema<unknown>>(schema: S, left: Input<S>, right: Input<S>): Ordering {
  if (['array', 'object', 'variant', 'ref'].includes(schema.rule.kind)) {
    throw new DefinitionError('Only scalar schemas have a portable ordering. Select a field to sort.')
  }
  return order(schema.rule, schema.parse(left), schema.parse(right))
}

/** Return the keys whose meanings changed, in declaration order. */
export function changedFields<S extends Schema<unknown>>(schema: S, before: Input<S> | Infer<S>, after: Input<S> | Infer<S>) {
  const a = schema.parse(before), b = schema.parse(after)
  if (schema.rule.kind !== 'object' || typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
    throw new DefinitionError('changedFields() expects two object values.')
  }
  return schema.rule.fields.filter(f => !fieldEqual(f.value, f.name, a, b))
    .map(f => f.name as keyof Infer<S> & string)
}

/**
 * Create a shallow patch whose application reproduces the edited model's meaning.
 * An excluded change or a property deletion is never silently dropped.
 */
export function diff<S extends Shape, Base extends Shape>(
  patch: PatchSchema<S, Base>,
  before: NoInfer<ObjectValue<Base, 'output'>>,
  after: NoInfer<ObjectValue<Base, 'output'>>,
): ObjectValue<S, 'output'> {
  const rule = patchTarget(patch.rule)
  if (!rule) throw new DefinitionError('diff() expects a patch such as Model.partial().')
  const output = new OutputParser<Record<string, unknown>>(rule)
  const a = output.parse(before), b = output.parse(after)
  const writable = new Set(patch.rule.fields.map(f => f.name))
  const issues: Issue[] = []
  const changes: [string, unknown][] = []
  for (const { name, value } of rule.fields) {
    if (fieldEqual(value, name, a, b)) continue
    if (writable.has(name) && Object.hasOwn(b, name)) {
      changes.push([name, b[name]])
    } else {
      const code = writable.has(name) ? 'patch.unset' : 'patch.excluded'
      issues.push({ code, path: [name], message: defaultMessage(code) })
    }
  }
  if (issues.length) throw new ValidationError(issues)
  // Each value was checked and detached by the full model. Changed keys are all writable.
  return Object.fromEntries(changes) as ObjectValue<S, 'output'>
}
