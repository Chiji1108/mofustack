import { changedFields } from '@mofustack/schema'
import { TextInput, textKeys, type ControlKey, type InputModel, type ObjectValue,
  type Shape, type TextInputValue } from '@mofustack/schema/input'
import { Editor, snapshot } from './editor.js'

export type { Editor, FieldState, FormStatus } from './editor.js'

type Model<S extends Shape> = ObjectValue<S, 'output'>
type Draft<S extends Shape, K extends ControlKey<S>> = ReturnType<TextInput<S, K>['from']>

/** A Standard Schema parser plus optional, framework-independent editing state. */
export class Form<S extends Shape, K extends ControlKey<S>> extends TextInput<S, K> {
  constructor(model: InputModel<S>, names: readonly K[]) {
    super(model, names)
    Object.freeze(this)
  }

  /** Start from a checked record. Neither the record nor the editor is mutated by edits. */
  edit(saved: Model<S>): Editor<Draft<S, K>, Model<S>> {
    const value = this.model.output.parse(saved)
    return this.open(this.from(value), value)
  }

  /** Start a new record from possibly incomplete or invalid controls. */
  create(initial: TextInputValue<S, K>): Editor<Draft<S, K>, Model<S>> {
    const input: Record<string, unknown> = snapshot(initial)
    for (const key of this.textFields) {
      if (!Object.hasOwn(input, key)) {
        Object.defineProperty(input, key, { value: '', writable: true, enumerable: true, configurable: true })
      }
    }
    return this.open(input as Draft<S, K>)
  }

  private open(initial: Draft<S, K>, saved?: Model<S>): Editor<Draft<S, K>, Model<S>> {
    return new Editor({
      initial, saved,
      fields: this.model.rule.fields.map(f => f.name),
      optional: this.model.rule.fields.filter(f => f.optional && !this.textFields.some(k => k === f.name)).map(f => f.name),
      from: value => this.from(value),
      validate: draft => this['~standard'].validate(draft),
      changes: (a, b) => changedFields(this.model, a, b),
    })
  }
}

/** Use text controls for all unambiguous numeric and instant fields, or explicitly select a subset. */
export function form<S extends Shape>(model: InputModel<S>): Form<S, ControlKey<S>>
export function form<S extends Shape, K extends ControlKey<S>>(model: InputModel<S>, ...keys: [K, ...K[]]): Form<S, K>
export function form<S extends Shape, K extends ControlKey<S>>(model: InputModel<S>, ...keys: K[]) {
  return keys.length ? new Form(model, keys) : new Form(model, textKeys(model))
}
