import { defaultMessage } from './messages.js'
import { Parser, type Infer, type Input } from './parser.js'
import { DefinitionError } from './rules.js'
import { isDeclaration, type Schema } from './schema.js'
import { ValidationError, type Result, type StandardResult } from './validate.js'
import { sameValue } from './equality.js'

interface Conversion<S extends Schema<unknown>, T> {
  /** Map a validated schema value to an application value. */
  decode: (value: Infer<S>) => T
  /** Reconstruct input for the schema. The result is validated and normalized. */
  encode: (value: T) => Input<S>
  /** Supply value equality for objects such as Date. Defaults to Object.is. */
  equals?: (a: NoInfer<T>, b: NoInfer<T>) => boolean
}

function failure(code: 'codec.decode' | 'codec.encode' | 'codec.lossy') {
  return { issues: [{ code, path: [], message: defaultMessage(code) }] }
}

function apply<A, B>(fn: (value: A) => B, value: A, code: 'codec.decode' | 'codec.encode'): StandardResult<B> {
  let output: B
  try {
    output = fn(value)
  } catch (error) {
    if (error instanceof ValidationError) return { issues: error.issues }
    if (error instanceof DefinitionError) throw error
    return failure(code)
  }
  if (output && typeof output === 'object' && 'then' in output && typeof output.then === 'function') {
    throw new DefinitionError('codec() requires synchronous conversions.')
  }
  return { value: output }
}

/**
 * An application-only bidirectional parser. Both directions verify their round trip for every value.
 * Use pure synchronous callbacks. Custom functions are never portable IR.
 */
export class Codec<S extends Schema<unknown>, T> extends Parser<T, Input<S>> {
  readonly #back: (value: T) => StandardResult<Infer<S>>

  constructor(schema: S, conversion: Conversion<S, T>) {
    if (!isDeclaration(schema, 'schema') || typeof conversion?.decode !== 'function' ||
        typeof conversion.encode !== 'function' ||
        (conversion.equals !== undefined && typeof conversion.equals !== 'function')) {
      throw new DefinitionError('codec() expects a portable schema, decode, encode and an optional equals function.')
    }
    const { decode, encode, equals = Object.is } = conversion
    const back = (value: T): StandardResult<Infer<S>> => {
      const result = apply(encode, value, 'codec.encode')
      if (result.issues) return result
      return schema['~standard'].validate(result.value)
    }
    super(input => {
      const source = schema['~standard'].validate(input)
      if (source.issues) return source
      // Keep a separate snapshot. Mutating a decoded object must not erase evidence of lost information.
      const local = apply(decode, schema.parse(source.value), 'codec.decode')
      if (local.issues) return local
      const roundTrip = back(local.value)
      if (roundTrip.issues) return roundTrip
      return sameValue(schema, source.value, roundTrip.value) ? local : failure('codec.lossy')
    })
    this.#back = value => {
      const result = back(value)
      if (result.issues) return result
      const roundTrip = apply(decode, schema.parse(result.value), 'codec.decode')
      if (roundTrip.issues) return roundTrip
      const equal = equals(value, roundTrip.value)
      if (typeof equal !== 'boolean') throw new DefinitionError('codec() requires a synchronous boolean equals function.')
      return equal ? result : failure('codec.lossy')
    }
    Object.freeze(this)
  }

  decode(input: unknown): T {
    return this.parse(input)
  }

  encode(value: T): Infer<S> {
    const result = this.#back(value)
    if (result.issues) throw new ValidationError(result.issues)
    return result.value
  }

  safeEncode(value: T): Result<Infer<S>> {
    const result = this.#back(value)
    return result.issues
      ? { success: false, error: new ValidationError(result.issues) }
      : { success: true, data: result.value }
  }
}

export function codec<S extends Schema<unknown>, T>(schema: S, conversion: Conversion<S, T>) {
  return new Codec(schema, conversion)
}
