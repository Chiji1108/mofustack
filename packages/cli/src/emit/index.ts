import { DefinitionError } from '@mofustack/schema'
import { jsonSchema, type SchemaIR } from '@mofustack/schema/ir'
import type { Target } from '../config.js'
import { kotlin } from './kotlin.js'
import { checkModelName, nativeModels, type BackendOptions, type NativeModel } from './model.js'
import { rust } from './rust.js'
import { swift } from './swift.js'

export type { BackendOptions }

type Backend = (models: readonly NativeModel[], options: BackendOptions) => Map<string, string>
const backends = { swift, kotlin, rust } satisfies Record<Exclude<Target, 'json-schema'>, Backend>

const pretty = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

/** Generate files in memory from verified IR. */
export function emit(ir: SchemaIR, targets: readonly Target[], options: BackendOptions): Map<string, string> {
  const output = new Map([['schema.ir.json', pretty(ir)]])
  const names = new Set<string>()
  for (const { name } of [...ir.models, ...ir.inputs]) {
    checkModelName(name)
    if (names.has(name.toLowerCase())) throw new DefinitionError(`Model names must differ by more than case. Rename ${name}.`)
    names.add(name.toLowerCase())
  }
  let models: NativeModel[] | undefined
  for (const target of targets) {
    if (target === 'json-schema') {
      for (const { name, schema } of ir.models) {
        const document = jsonSchema(schema, 'draft-2020-12', 'input', ir.models)
        output.set(`${name}.schema.json`, pretty({ ...document, title: name }))
      }
    } else {
      models ??= nativeModels(ir)
      for (const [name, content] of backends[target](models, options)) output.set(name, content)
    }
  }
  return output
}
