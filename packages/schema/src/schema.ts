import {
  checkBounds, checkBrand, checkBrandTests, checkTextTest, type TextTest, checkCases, checkComparison, checkNumberBounds, DefinitionError,
  type Rule, type ObjectRule, type TextRule, type IntegerRule, type NumberRule, type Operator, type Format,
  defaultLiteral, type ArrayRule, type Field, type ImmutableValue, type ScalarRule, type Comparison, type VariantRule, type EnumRule,
} from './rules.js'
import * as tests from './formats.js'
import { FieldParser, Parser } from './parser.js'
import { validate, validatePatch, ValidationError } from './validate.js'

// Node can load TypeScript declarations without type checking. Fail on ignored options.
function checkArgs(call: string, length: number, count: 0 | 1 | 2 | 3) {
  if (length === count) return
  const hint = call === 'text()' || call === 'integer()' ? ' Chain constraints with .min() or .max().' : ''
  const message = [' takes no arguments.', ' expects one argument.', ' expects two arguments.', ' expects three arguments.'][count]
  throw new DefinitionError(call + message + hint)
}

// Linked workspaces can load more than one copy. Keep identity metadata out of the JSON contract.
const marker = Symbol.for('@mofustack/schema/3')
const baseKey = Symbol.for('@mofustack/schema/3/base')
const patchKey = Symbol.for('@mofustack/schema/3/patch')
interface Declarations {
  schema: Schema<unknown>
  output: OutputParser<unknown>
  optional: OptionalField<unknown>
  default: DefaultField<ImmutableValue>
  input: { model: { rule: ObjectRule }; textFields: readonly string[] }
}

export function mark(value: object, kind: keyof Declarations) {
  Object.defineProperty(value, marker, { value: kind })
}

export function isDeclaration<K extends keyof Declarations>(value: unknown, kind: K): value is Declarations[K] {
  return typeof value === 'object' && value !== null && marker in value && value[marker] === kind
}

export function original(rule: Rule & { [baseKey]?: Rule }) {
  return rule[baseKey] ?? rule
}

export function patchTarget(rule: Rule & { [patchKey]?: ObjectRule }) {
  return rule[patchKey]
}

function nullable<R extends Rule>(rule: R) {
  const result = { ...rule, nullable: true as const }
  Object.defineProperty(result, baseKey, { value: original(rule) })
  return result
}

/** Read a complete value without applying defaults to missing fields, including nested objects. */
export class OutputParser<T> extends Parser<T> {
  readonly rule: Rule

  constructor(rule: Rule) {
    super(input => validate<T>(rule, input, undefined, undefined, false, 'output'))
    mark(this, 'output')
    this.rule = rule
    Object.freeze(this)
  }
}

export class Schema<T, I = T, R extends Rule = Rule> extends Parser<T, I> {
  readonly rule: R
  #output?: OutputParser<T>

  constructor(rule: R) {
    super(input => validate<T>(rule, input))
    mark(this, 'schema')
    this.rule = Object.freeze(rule)
    // WebKit installs subclass private fields after super(). Freeze after that initialization.
    if (rule.kind !== 'object' || new.target === Schema) Object.freeze(this)
  }

  /** Read a saved value. Missing fields with defaults are reported as required. */
  get output(): OutputParser<T> { return this.#output ??= new OutputParser(this.rule) }

  /** Build from typed input with field and literal completions. Use parse() for unknown data. */
  create(input: I): T {
    return this.parse(input)
  }

  /** Allow explicit null. An object key is still required. */
  nullable(): Schema<T | null, I | null, R & { nullable: true }> {
    checkArgs('nullable()', arguments.length, 0)
    return new Schema(nullable(this.rule))
  }

  /** Allow an object key to be absent. Explicit undefined is never JSON. */
  optional(): OptionalField<T, I, R> {
    checkArgs('optional()', arguments.length, 0)
    return new OptionalField(this)
  }
}

export class OptionalField<T, I = T, R extends Rule = Rule> {
  readonly schema: Schema<T, I, R>

  constructor(schema: Schema<T, I, R>) {
    this.schema = schema
    mark(this, 'optional')
    Object.freeze(this)
  }

  nullable(): OptionalField<T | null, I | null, R & { nullable: true }> {
    checkArgs('nullable()', arguments.length, 0)
    return this.schema.nullable().optional()
  }
}

export class DefaultField<T extends ImmutableValue, R extends ScalarRule = ScalarRule, I extends ImmutableValue = T> {
  readonly schema: ScalarSchema<T, R, I>
  readonly fallback: T

  constructor(schema: ScalarSchema<T, R, I>, fallback: I) {
    this.schema = schema
    mark(this, 'default')
    const result = schema['~standard'].validate(fallback)
    if (result.issues) throw new DefinitionError(`${schema.rule.kind}() has an invalid default [${result.issues[0]?.code}]. ${result.issues[0]?.message}`)
    this.fallback = result.value
    Object.freeze(this)
  }
}

export class ScalarSchema<T extends ImmutableValue, R extends ScalarRule = ScalarRule, I extends ImmutableValue = T> extends Schema<T, I, R> {
  override nullable(): ScalarSchema<T | null, R & { nullable: true }, I | null> {
    checkArgs('nullable()', arguments.length, 0)
    return new ScalarSchema(nullable(this.rule))
  }

  /** Fill an absent key on input. A supplied null still has to pass validation. */
  default(value: I): DefaultField<T, R, I> {
    checkArgs('default()', arguments.length, 1)
    return new DefaultField(this, value)
  }
}

export type Shape = Record<string, Schema<unknown> | OptionalField<unknown> | DefaultField<ImmutableValue>>
type Side = 'input' | 'output'
export type FieldValue<F, Mode extends Side> =
  F extends Schema<unknown> ? NonNullable<F['~standard']['types']>[Mode] :
  F extends { readonly schema: infer S extends Schema<unknown> } ? FieldValue<S, Mode> : never
type OptionalOn<Mode extends Side> = OptionalField<unknown> | (Mode extends 'input' ? DefaultField<ImmutableValue> : never)
// Materialize a plain object in IDE hovers and assignment errors.
export type Simplify<T> = { [K in keyof T]: T[K] } & {}
export type ObjectValue<S extends Shape, Mode extends Side> = Simplify<{
  -readonly [K in keyof S as S[K] extends OptionalOn<Mode> ? never : K]: FieldValue<S[K], Mode>
} & {
  -readonly [K in keyof S as S[K] extends OptionalOn<Mode> ? K : never]?: FieldValue<S[K], Mode>
}>

export type FieldMap<O, I, Controls extends string = never> = {
  readonly [K in keyof O]-?: FieldParser<K extends Controls ? O[K] : Required<O>[K], Required<I>[K & keyof I], K & string>
}
type PatchShape<S extends Shape> = {
  [K in keyof S]: OptionalField<FieldValue<S[K], 'output'>, FieldValue<S[K], 'input'>, ValueRule<S[K]>>
}
export type ValueRule<F> = F extends { readonly rule: infer R extends Rule } ? R
  : F extends { readonly schema: { readonly rule: infer R extends Rule } } ? R : never
type Group<F> = ValueRule<F> extends { kind: 'decimal'; scale: infer N extends number } ? `decimal.${N}`
  : ValueRule<F> extends { kind: infer K extends 'integer' | 'number' | 'int64' | 'uint64' | 'bigInteger' | 'instant' } ? K
  : ValueRule<F> extends { kind: 'text'; brand?: never; format?: infer Fmt } ? [Fmt] extends [never] ? 'plain' : Fmt : never
type Comparable<S extends Shape> = {
  [K in keyof S]: [Group<S[K]>] extends [never] ? never : K
}[keyof S] & string
type Compatible<S extends Shape, K extends keyof S> = Exclude<{
  [P in keyof S]: [Group<S[P]>] extends [never] ? never :
    Group<S[P]> extends Group<S[K]> ? Group<S[K]> extends Group<S[P]> ? P : never : never
}[keyof S], K> & string

export function fieldMap<O, I, K extends string = never>(rule: ObjectRule, controls?: ReadonlySet<string>): FieldMap<O, I, K> {
  const entries = rule.fields.map(({ name, value, optional }) =>
    [name, new FieldParser(name, input => validate(value, input, name, controls, optional))] as const)
  return Object.freeze(Object.fromEntries(entries)) as FieldMap<O, I, K>
}

function keysOf(shape: Shape, keys: string[], call: string) {
  if (!keys.length || new Set(keys).size !== keys.length || keys.some(key => !Object.hasOwn(shape, key))) {
    throw new DefinitionError(`${call} expects one or more distinct field names from ${Object.keys(shape).join(', ')}.`)
  }
  return new Set(keys)
}

function declaration(name: string, field: Shape[string]): Field {
  if (isDeclaration(field, 'default')) {
    return Object.freeze({ name, optional: true, value: field.schema.rule, default: defaultLiteral(field.fallback) })
  }
  if (isDeclaration(field, 'optional')) {
    return Object.freeze({ name, optional: true, value: field.schema.rule })
  }
  if (!isDeclaration(field, 'schema')) {
    throw new DefinitionError(`Field "${name}" needs a Mofu schema. Try text() or integer().`)
  }
  return Object.freeze({ name, optional: false, value: field.rule })
}

function assertShape(shape: unknown, call: string) {
  if (!shape || typeof shape !== 'object' || Array.isArray(shape) ||
      (Object.getPrototypeOf(shape) !== Object.prototype && Object.getPrototypeOf(shape) !== null) ||
      Object.getOwnPropertySymbols(shape).length) {
    throw new DefinitionError(`${call} expects a plain record with string keys.`)
  }
}

export class ObjectSchema<S extends Shape, Base extends Shape = S> extends Schema<ObjectValue<S, 'output'>, ObjectValue<S, 'input'>, ObjectRule> {
  readonly #shape: S
  readonly #source: ObjectRule
  #fields?: FieldMap<ObjectValue<S, 'output'>, ObjectValue<S, 'input'>>

  constructor(shape: S, checks?: readonly Comparison[], source?: ObjectRule) {
    assertShape(shape, 'object()')
    const immutable = Object.freeze({ ...shape })
    const fields = Object.freeze(Object.entries(immutable).map(([name, value]) => declaration(name, value)))
    for (const check of checks ?? []) checkComparison(fields, check, 'compare()')
    const rule: ObjectRule = { kind: 'object', fields, ...(checks?.length && { checks: Object.freeze(checks) }) }
    if (source && new.target === PatchSchema) Object.defineProperty(rule, patchKey, { value: source })
    super(rule)
    this.#shape = immutable
    this.#source = source ?? this.rule
    Object.freeze(this)
  }

  /** Reuse the original declarations, including optionality and defaults. */
  get shape(): Readonly<S> { return this.#shape }

  /** Validate a single supplied value, with its field name in the issue path. */
  get fields() { return this.#fields ??= fieldMap(this.rule) }

  /** Allow top-level omissions and remove defaults so missing keys mean no change. */
  partial(): PatchSchema<PatchShape<S>, Base> {
    checkArgs('partial()', arguments.length, 0)
    const shape = Object.fromEntries(Object.entries(this.shape).map(([key, field]) =>
      [key, isDeclaration(field, 'schema') ? field.optional() : field.schema.optional()]))
    return new PatchSchema<PatchShape<S>, Base>(shape as PatchShape<S>, this.rule.checks, this.#source)
  }

  private project(keys: string[], pick: boolean) {
    const selected = keysOf(this.shape, keys, pick ? 'pick()' : 'omit()')
    const keep = (key: string) => selected.has(key) === pick
    const entries = Object.entries(this.shape).filter(([name]) => keep(name))
    const checks = this.rule.checks?.filter(c => keep(c.field) && keep(c.other))
    return { shape: Object.fromEntries(entries), checks }
  }

  pick<K extends keyof S & string>(...keys: [K, ...K[]]): ObjectSchema<Pick<S, K>, Base> {
    const { shape, checks } = this.project(keys, true)
    return new ObjectSchema<Pick<S, K>, Base>(shape as Pick<S, K>, checks, this.#source)
  }

  omit<K extends keyof S & string>(...keys: [K, ...K[]]): ObjectSchema<Omit<S, K>, Base> {
    const { shape, checks } = this.project(keys, false)
    return new ObjectSchema<Omit<S, K>, Base>(shape as Omit<S, K>, checks, this.#source)
  }

  extend<const E extends Shape>(extra: E & { [K in keyof E & keyof S]: never }): ObjectSchema<S & E> {
    checkArgs('extend()', arguments.length, 1)
    assertShape(extra, 'extend()')
    for (const key of Object.keys(extra)) {
      if (Object.hasOwn(this.shape, key)) throw new DefinitionError(`extend() would replace "${key}". Use omit() first.`)
    }
    return new ObjectSchema<S & E>({ ...this.shape, ...extra }, this.rule.checks)
  }

  /** Attach a comparison to the first field. Absent, null or invalid operands skip this check. */
  compare<K extends Comparable<S>>(
    field: K,
    op: Group<S[K]> extends 'integer' | 'number' | 'date' | 'time' | 'dateTime' | 'instant' | 'int64' | 'uint64' | 'bigInteger' | `decimal.${number}` ? Operator : '==' | '!=',
    other: Compatible<S, NoInfer<K>>,
  ): ObjectSchema<S> {
    checkArgs('compare()', arguments.length, 3)
    const checks = this.rule.checks ?? []
    return new ObjectSchema(this.#shape, [...checks, Object.freeze({ field, op, other })])
  }

}

export class PatchSchema<S extends Shape, Base extends Shape> extends ObjectSchema<S, Base> {
  /** Apply only allowed changes, then validate the full model before returning a fresh value. */
  applyTo(current: ObjectValue<Base, 'output'>, changes: ObjectValue<S, 'input'>): ObjectValue<Base, 'output'> {
    const model = patchTarget(this.rule)
    if (!model) throw new DefinitionError('Use partial() on a model to create a patch.')
    const result = validatePatch<ObjectValue<Base, 'output'>>(model, this.rule, current, changes)
    if (result.issues) throw new ValidationError(result.issues)
    return result.value
  }
}

export function object<const S extends Shape>(shape: S): ObjectSchema<S> {
  checkArgs('object()', arguments.length, 1)
  return new ObjectSchema(shape)
}

type Cases = Record<string, Schema<unknown, unknown, ObjectRule>>
type ValidCases<Tag extends string, C extends Cases> = {
  [K in keyof C]: null extends FieldValue<C[K], 'output'> ? never
    : Tag extends keyof FieldValue<C[K], 'output'> ? never : C[K]
}
type Variant<Tag extends string, C extends Cases, Mode extends Side> = {
  [P in keyof C]: Simplify<Record<Tag, P> & FieldValue<C[P], Mode>>
}[keyof C]

/** A flattened tagged union. The discriminator is owned by the union. */
export function variant<const Tag extends string, const C extends Cases>(
  tag: Tag, cases: C & ValidCases<NoInfer<Tag>, C>,
): Schema<Variant<Tag, C, 'output'>, Variant<Tag, C, 'input'>, VariantRule> {
  checkArgs('variant()', arguments.length, 2)
  assertShape(cases, 'variant()')
  const entries = Object.entries(cases)
  if (!tag || typeof tag !== 'string' || entries.length < 2) throw new DefinitionError('variant() needs a tag and two or more cases.')
  const branches = entries.map(([name, schema]) => {
    if (!name || !isDeclaration(schema, 'schema') || schema.rule.kind !== 'object' ||
        ('nullable' in schema.rule && schema.rule.nullable) || schema.rule.fields.some(f => f.name === tag)) {
      throw new DefinitionError(`variant().${name} must be an object without a "${tag}" field.`)
    }
    return Object.freeze({ name, value: schema.rule })
  })
  return new Schema({ kind: 'variant', tag, cases: Object.freeze(branches) })
}

/** A finite string union. Use lowerCamelCase values for native enum generation. */
export function enumOf<const V extends [string, ...string[]]>(...values: V): ScalarSchema<V[number], EnumRule> {
  checkCases(values, 'enumOf()')
  return new ScalarSchema({ kind: 'enum', values: Object.freeze(values) })
}

declare const brand: unique symbol
export type Brand<Name extends string> = string & { readonly [brand]: Name }
/** Accept raw strings and this ID, while rejecting values already tagged with a different ID. */
export type BrandInput<Name extends string> = string & { readonly [brand]?: Name }
export interface FormattedTextRule<F extends Format> extends TextRule {
  readonly format?: F
  readonly brand?: never
  readonly nullable?: true
}

export class TextSchema<F extends Format = never> extends ScalarSchema<string, FormattedTextRule<F>> {
  /** Count Unicode scalar values, including combining marks. */
  min(n: number): TextSchema<F> {
    checkArgs('min()', arguments.length, 1)
    checkBounds('text().min()', n, this.rule.maxLength ?? Number.MAX_SAFE_INTEGER, true)
    return new TextSchema<F>({ ...this.rule, minLength: Math.max(n, this.rule.minLength ?? 0) })
  }
  max(n: number): TextSchema<F> {
    checkArgs('max()', arguments.length, 1)
    checkBounds('text().max()', this.rule.minLength ?? 0, n, true)
    return new TextSchema<F>({ ...this.rule, maxLength: Math.min(n, this.rule.maxLength ?? n) })
  }
  length(n: number): TextSchema<F> {
    checkArgs('length()', arguments.length, 1)
    return this.min(n).max(n)
  }
  nonempty(): TextSchema<F> {
    checkArgs('nonempty()', arguments.length, 0)
    return this.min(1)
  }

  private add(test: TextTest): TextSchema<F> {
    checkTextTest(test, 'text().' + test.op + '()')
    const tests = Object.freeze([...(this.rule.tests ?? []), Object.freeze(test)])
    return new TextSchema<F>({ ...this.rule, tests })
  }

  /** Match literal Unicode scalars, including combining marks. */
  startsWith(value: string): TextSchema<F> {
    checkArgs('text().startsWith()', arguments.length, 1)
    return this.add({ op: 'startsWith', value })
  }

  endsWith(value: string): TextSchema<F> {
    checkArgs('text().endsWith()', arguments.length, 1)
    return this.add({ op: 'endsWith', value })
  }

  includes(value: string): TextSchema<F> {
    checkArgs('text().includes()', arguments.length, 1)
    return this.add({ op: 'includes', value })
  }

  /** Reject surrounding Unicode white space. Never modifies the input. */
  trimmed(): TextSchema<F> {
    checkArgs('text().trimmed()', arguments.length, 0)
    return this.add({ op: 'trimmed' })
  }

  /** Type-safe output identifier. Input remains an ordinary string. */
  brand<const N extends string>(name: N): Schema<Brand<N>, BrandInput<N>, TextRule> {
    checkArgs('brand()', arguments.length, 1)
    checkBrand(name, 'brand()')
    checkBrandTests(this.rule, 'brand()')
    return new Schema<Brand<N>, BrandInput<N>, TextRule>({ ...this.rule, brand: name })
  }
}

export function text(): TextSchema {
  checkArgs('text()', arguments.length, 0)
  return new TextSchema({ kind: 'text' })
}

function formatted<F extends Format>(format: F, test: (s: string) => boolean, argc: number): TextSchema<F> {
  checkArgs(format + '()', argc, 0)
  return new TextSchema<F>(tests.checkedText({ kind: 'text', format }, test))
}

export function email() { return formatted('email', tests.email, arguments.length) }
export function url() { return formatted('url', tests.url, arguments.length) }
export function uuid() { return formatted('uuid', tests.uuid, arguments.length) }
/** Standard, canonically padded Base64 text. For binary values, use bytes() with json(). */
export function base64() { return formatted('base64', tests.base64, arguments.length) }
/** Dotted IPv4 without octal notation or leading zeroes. */
export function ipv4() { return formatted('ipv4', tests.ipv4, arguments.length) }
/** ASCII hostname, one or more labels, without a final dot or port. */
export function hostname() { return formatted('hostname', tests.hostname, arguments.length) }
/** Lowercase ASCII letters and digits, separated by single hyphens. */
export function slug() { return formatted('slug', tests.slug, arguments.length) }
/** A 128-bit ULID in 26 Crockford Base32 characters. */
export function ulid() { return formatted('ulid', tests.ulid, arguments.length) }
export function date() { return formatted('date', tests.date, arguments.length) }
export function time() { return formatted('time', tests.time, arguments.length) }
export function dateTime() { return formatted('dateTime', tests.dateTime, arguments.length) }

export class NumberSchema extends ScalarSchema<number, NumberRule> {
  min(n: number): NumberSchema {
    checkArgs('min()', arguments.length, 1)
    checkNumberBounds('number().min()', n, this.rule.maximum ?? Number.MAX_VALUE)
    return new NumberSchema({ ...this.rule, minimum: Math.max(n, this.rule.minimum ?? n) })
  }
  max(n: number): NumberSchema {
    checkArgs('max()', arguments.length, 1)
    checkNumberBounds('number().max()', this.rule.minimum ?? -Number.MAX_VALUE, n)
    return new NumberSchema({ ...this.rule, maximum: Math.min(n, this.rule.maximum ?? n) })
  }
}

export function number(): NumberSchema {
  checkArgs('number()', arguments.length, 0)
  return new NumberSchema({ kind: 'number' })
}

export class IntegerSchema extends ScalarSchema<number, IntegerRule> {
  min(n: number): IntegerSchema {
    checkArgs('min()', arguments.length, 1)
    checkBounds('integer().min()', n, this.rule.maximum ?? Number.MAX_SAFE_INTEGER, false)
    return new IntegerSchema({ ...this.rule, minimum: Math.max(n, this.rule.minimum ?? n) })
  }
  max(n: number): IntegerSchema {
    checkArgs('max()', arguments.length, 1)
    checkBounds('integer().max()', this.rule.minimum ?? Number.MIN_SAFE_INTEGER, n, false)
    return new IntegerSchema({ ...this.rule, maximum: Math.min(n, this.rule.maximum ?? n) })
  }
  positive(): IntegerSchema {
    checkArgs('positive()', arguments.length, 0)
    return this.min(1)
  }
  nonnegative(): IntegerSchema {
    checkArgs('nonnegative()', arguments.length, 0)
    return this.min(0)
  }
}

/** A safe integer, bounded inclusively. Strings and booleans are rejected. */
export function integer(): IntegerSchema {
  checkArgs('integer()', arguments.length, 0)
  return new IntegerSchema({ kind: 'integer' })
}

export function boolean(): ScalarSchema<boolean, { readonly kind: 'boolean' }> {
  checkArgs('boolean()', arguments.length, 0)
  return new ScalarSchema({ kind: 'boolean' })
}

export class ArraySchema<T, I = T> extends Schema<T[], I[], ArrayRule> {
  min(n: number): ArraySchema<T, I> {
    checkArgs('min()', arguments.length, 1)
    checkBounds('array().min()', n, this.rule.maxItems ?? Number.MAX_SAFE_INTEGER, true)
    return new ArraySchema({ ...this.rule, minItems: Math.max(n, this.rule.minItems ?? 0) })
  }
  max(n: number): ArraySchema<T, I> {
    checkArgs('max()', arguments.length, 1)
    checkBounds('array().max()', this.rule.minItems ?? 0, n, true)
    return new ArraySchema({ ...this.rule, maxItems: Math.min(n, this.rule.maxItems ?? n) })
  }
  length(n: number): ArraySchema<T, I> {
    checkArgs('length()', arguments.length, 1)
    return this.min(n).max(n)
  }
  nonempty(): ArraySchema<T, I> {
    checkArgs('nonempty()', arguments.length, 0)
    return this.min(1)
  }
}

export function array<T, I>(items: Schema<T, I>): ArraySchema<T, I> {
  checkArgs('array()', arguments.length, 1)
  if (!isDeclaration(items, 'schema')) throw new DefinitionError('Expected an item schema. Use nullable() for null elements.')
  return new ArraySchema({ kind: 'array', items: items.rule })
}
