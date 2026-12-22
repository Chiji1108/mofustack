import { Parser } from './parser.js'
import { fieldMap, isDeclaration, mark, type DefaultField, type FieldMap, type FieldValue, type ObjectValue,
  type OptionalField, type Schema, type Shape, type Simplify, type ValueRule } from './schema.js'
import { checkTextFields, DefinitionError, supportsText, type DecimalRule, type InstantRule, type IntegerRule,
  type NumberRule, type ObjectRule, type ImmutableValue, type WideRule } from './rules.js'
import { validate } from './validate.js'

export type { Shape, ObjectValue } from './schema.js'

export type ControlKey<S extends Shape> = {
  [K in keyof S]: S[K] extends DefaultField<ImmutableValue> ? never :
    ValueRule<S[K]> extends IntegerRule | NumberRule | WideRule | DecimalRule | InstantRule
      ? S[K] extends OptionalField<unknown> ? null extends FieldValue<S[K], 'output'> ? never : K : K
      : never
}[keyof S] & string

type TextInputs<T, K extends string> = { [P in keyof T]: P extends K ? string : T[P] }
export type TextInputValue<S extends Shape, K extends string> = TextInputs<ObjectValue<S, 'input'>, K>

// A draft can be mutated in place. Never share a nested record or list with the last saved model.
function copyValue(value: unknown): unknown {
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (Array.isArray(value)) return value.map(copyValue)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, copyValue(child)]))
  }
  return value
}

export type InputModel<S extends Shape> = Schema<ObjectValue<S, 'output'>, ObjectValue<S, 'input'>, ObjectRule>
  & { readonly shape: S }

export class TextInput<S extends Shape, K extends ControlKey<S>> extends Parser<ObjectValue<S, 'output'>, TextInputValue<S, K>> {
  readonly model: InputModel<S>
  readonly textFields: readonly K[]
  readonly fields: FieldMap<ObjectValue<S, 'output'>, TextInputValue<S, K>, K>

  constructor(model: InputModel<S>, names: readonly K[]) {
    if (!isDeclaration(model, 'schema') || model.rule.kind !== 'object' || !('shape' in model)) {
      throw new DefinitionError('Provide an object schema such as object({ count: integer() }).')
    }
    checkTextFields(model.rule.fields, names, 'textInput()')
    const controls = new Set(names)
    super(input => validate(model.rule, input, undefined, controls))
    mark(this, 'input')
    this.model = model
    this.textFields = Object.freeze([...names])
    this.fields = fieldMap(model.rule, controls)
    if (new.target === TextInput) Object.freeze(this)
  }

  /** Project a typed model into editable inputs, leaving every other field intact. */
  from(value: ObjectValue<S, 'output'>): Simplify<TextInputValue<S, K> & Record<K, string>> {
    const draft = copyValue(value) as Record<string, unknown>
    for (const key of this.textFields) {
      if (Object.hasOwn(draft, key)) draft[key] = draft[key] == null ? '' : String(draft[key])
      else Object.defineProperty(draft, key, { value: '', writable: true, enumerable: true, configurable: true })
    }
    return draft as Simplify<TextInputValue<S, K> & Record<K, string>>
  }
}

/** Select text representations that have a unique interpretation for a blank string. */
export function textKeys<S extends Shape>(model: InputModel<S>): ControlKey<S>[] {
  if (!isDeclaration(model, 'schema') || model.rule.kind !== 'object') {
    throw new DefinitionError('Expected an object schema.')
  }
  return model.rule.fields.filter(field => supportsText(field.value) && field.default === undefined &&
    !(field.optional && field.value.nullable)).map(f => f.name as ControlKey<S>)
}

/** Read selected numeric and instant values from strings, for example CLI arguments or text columns. */
export function textInput<S extends Shape, K extends ControlKey<S>>(
  model: InputModel<S>, ...keys: [K, ...K[]]
): TextInput<S, K> {
  if (!keys.length) throw new DefinitionError('Specify the names of fields to read as strings.')
  return new TextInput(model, keys)
}
