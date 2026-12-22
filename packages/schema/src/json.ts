import { encodeBase64 } from './base64.js'
import { validate, ValidationError, type Result } from './validate.js'
import { isDeclaration, type Brand, type OutputParser, type Schema } from './schema.js'
import { Parser, type Infer, type Input } from './parser.js'
import { defaultMessage } from './messages.js'
import { DefinitionError } from './rules.js'
import { jsonSchema } from './json-schema.js'
import type { Instant, Decimal } from './values.js'

type JsonValue<T> = T extends bigint | Uint8Array | Brand<string> | Instant | Decimal ? string
  : T extends string ? string extends T ? string : T // erase optional ID hints, retain enum literals
  : T extends readonly (infer U)[] ? JsonValue<U>[]
  : T extends object ? { [K in keyof T]: JsonValue<T[K]> }
  : T

type Source = Schema<unknown> | OutputParser<unknown>

/** Wire values are ordinary JSON. Decimal digits are never routed through a JSON number. */
export type JsonInput<S extends Source> = JsonValue<Input<S>>
export type JsonOutput<S extends Source> = JsonValue<Infer<S>>

interface JsonSchemas {
  readonly input: (options?: { target: string }) => Record<string, unknown>
  readonly output: (options?: { target: string }) => Record<string, unknown>
}

export interface JsonCodec<S extends Source> {
  /** Standard JSON Schema describes the JSON representation, including text-encoded integers. */
  readonly '~standard': {
    readonly version: 1
    readonly vendor: 'mofu'
    readonly types?: { readonly input: JsonInput<S>; readonly output: JsonOutput<S> }
    readonly jsonSchema: JsonSchemas
  }
  /** Both projections default to JSON Schema Draft 2020-12. */
  readonly schema: JsonSchemas
  /** Standard Schema decoder from JSON values into typed domain values. */
  readonly decoder: Parser<Infer<S>, JsonInput<S>>
  readonly decode: (value: unknown) => Infer<S>
  readonly safeDecode: (value: unknown) => Result<Infer<S>>
  readonly encode: (value: Infer<S>) => JsonOutput<S>
  readonly safeEncode: (value: Infer<S>) => Result<JsonOutput<S>>
  readonly parse: (text: string) => Infer<S>
  readonly safeParse: (text: string) => Result<Infer<S>>
  readonly stringify: (value: Infer<S>) => string
}

function encodeValue(value: unknown): unknown {
  if (typeof value === 'bigint') return String(value)
  if (value instanceof Uint8Array) return encodeBase64(value)
  if (Array.isArray(value)) return value.map(encodeValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v)]))
  }
  return value
}

/** Decode a parsed JSON value with decode(), or a JSON document with parse(). */
export function json<S extends Source>(schema: S): JsonCodec<S> {
  const complete = isDeclaration(schema, 'output')
  if (!complete && !isDeclaration(schema, 'schema')) throw new DefinitionError('json() expects a portable schema or its output.')
  const project = (side: 'input' | 'output') => (options?: { target: string }) => jsonSchema(schema.rule, options?.target, side === 'input' && complete ? 'complete' : side)
  const projections = Object.freeze({ input: project('input'), output: project('output') })
  const standard: JsonCodec<S>['~standard'] = Object.freeze({
    version: 1, vendor: 'mofu',
    jsonSchema: projections,
  })
  const decoder = new Parser<Infer<S>, JsonInput<S>>(value =>
    validate<Infer<S>>(schema.rule, value, undefined, undefined, false, complete ? 'jsonOutput' : 'json'))
  const decode = (value: unknown) => decoder.parse(value)
  const safeEncode = (value: Infer<S>): Result<JsonOutput<S>> => {
    const checked = validate<Infer<S>>(schema.rule, value, undefined, undefined, false, 'output')
    if (checked.issues) return { success: false, error: new ValidationError(checked.issues) }
    // All converted leaves have already passed their declaration's output validator.
    return { success: true, data: encodeValue(checked.value) as JsonOutput<S> }
  }
  const encode = (value: Infer<S>) => {
    const result = safeEncode(value)
    if (!result.success) throw result.error
    return result.data
  }
  const safeParse = (text: string): Result<Infer<S>> => {
    let raw: unknown
    try {
      if (typeof text !== 'string') throw new TypeError()
      raw = JSON.parse(text)
    }
    catch {
      const code = 'json.syntax'
      return { success: false, error: new ValidationError([{ path: [], code, message: defaultMessage(code) }]) }
    }
    return decoder.safeParse(raw)
  }
  return Object.freeze({
    '~standard': standard, schema: projections,
    decoder, decode, encode, safeEncode, safeParse,
    safeDecode: (value: unknown) => decoder.safeParse(value),
    parse: (text: string) => {
      const result = safeParse(text)
      if (!result.success) throw result.error
      return result.data
    },
    stringify: (value: Infer<S>) => JSON.stringify(encode(value)),
  })
}
