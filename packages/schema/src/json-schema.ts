import type { Rule, ObjectRule } from './rules.js'
import { DefinitionError } from './rules.js'

const base64Pattern = '^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$'

type JsonSchema = Record<string, unknown>
// Complete input accepts the usual spellings but requires all previously materialized defaults.
type Side = 'input' | 'complete' | 'output'
type Models = readonly { name: string; schema: Rule }[]

/** Emit a self-contained document. Custom annotations preserve checks outside JSON Schema. */
export function jsonSchema(
  rule: Rule, target = 'draft-2020-12', side: Side = 'input', models: Models = [],
): JsonSchema {
  if (target !== 'draft-2020-12' && target !== 'draft-07') {
    throw new DefinitionError(`Unsupported JSON Schema target "${target}". Use draft-2020-12 or draft-07.`)
  }
  const legacy = target === 'draft-07'
  const $schema = legacy ? 'http://json-schema.org/draft-07/schema#' : 'https://json-schema.org/draft/2020-12/schema'
  const key = legacy ? 'definitions' : '$defs'
  const definitions = new Map<string, JsonSchema>()
  const index = new Map(models.map(m => [m.name, m.schema]))

  function resolve(name: string) {
    const definition = index.get(name)
    if (!definition) throw new DefinitionError(`Missing referenced model "${name}". Supply IR models to jsonSchema().`)
    return definition
  }

  function properties(r: ObjectRule, discriminator?: { tag: string; name: string }): JsonSchema {
    const fields = Object.fromEntries(r.fields.map(f => {
      const property = convert(f.value)
      if (side !== 'complete' && f.default !== undefined) property.default = f.default
      return [f.name, property]
    }))
    const required = r.fields.filter(f => !f.optional || (side !== 'input' && f.default !== undefined)).map(f => f.name)
    if (discriminator) required.unshift(discriminator.tag)
    return {
      properties: discriminator ? { [discriminator.tag]: { const: discriminator.name }, ...fields } : fields,
      required, additionalProperties: false,
      ...(r.checks && { 'x-mofu-checks': r.checks }),
    }
  }

  function convert(r: Rule): JsonSchema {
    if (r.kind === 'ref') {
      if (!definitions.has(r.name)) {
        definitions.set(r.name, {})
        definitions.set(r.name, convert(resolve(r.name)))
      }
      const pointer = encodeURIComponent(r.name.replaceAll('~', '~0').replaceAll('/', '~1'))
      const base = { $ref: `#/${key}/${pointer}` }
      return r.nullable ? { anyOf: [base, { type: 'null' }] } : base
    }
    if (r.kind === 'variant') {
      const oneOf: JsonSchema[] = r.cases.map(({ name, value }) => {
        const payload = value.kind === 'ref' ? resolve(value.name) : value
        if (payload.kind !== 'object') throw new DefinitionError('Variant cases must be objects.')
        return { type: 'object', ...properties(payload, { tag: r.tag, name }) }
      })
      if (r.nullable) oneOf.push({ type: 'null' })
      return { oneOf }
    }
    const type = r.kind === 'object' || r.kind === 'array' || r.kind === 'integer' || r.kind === 'number' ||
      r.kind === 'boolean' ? r.kind : 'string'
    const schema: JsonSchema = { type: r.nullable ? [type, 'null'] : type }
    switch (r.kind) {
      case 'object': return { ...schema, ...properties(r) }
      case 'enum':
        schema.enum = r.nullable ? [...r.values, null] : [...r.values]
        break
      case 'text':
        if (r.minLength !== undefined) schema.minLength = r.minLength
        if (r.maxLength !== undefined) schema.maxLength = r.maxLength
        if (r.tests) schema['x-mofu-text'] = r.tests
        if (r.brand) schema['x-mofu-brand'] = r.brand
        if (r.format) {
          schema['x-mofu-format'] = r.format
          if (r.format === 'time') schema.pattern = '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
          else if (r.format === 'base64') {
            schema.contentEncoding = 'base64'
            schema.pattern = base64Pattern
          }
          else if (r.format === 'slug') schema.pattern = '^[a-z0-9]+(-[a-z0-9]+)*$'
          else if (r.format === 'ulid') schema.pattern = '^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$'
          else schema.format = r.format === 'url' ? 'uri' : r.format === 'dateTime' ? 'date-time' : r.format
        }
        break
      case 'emoji':
        schema['x-mofu-type'] = { kind: r.kind, version: r.version, allowUnqualified: r.allowUnqualified }
        schema.minLength = 1
        break
      case 'int64':
      case 'uint64':
      case 'bigInteger':
        if (r.kind !== 'bigInteger') schema.maxLength = 20
        schema.pattern = r.kind === 'uint64' ? '^(0|[1-9][0-9]*)$' : '^(0|-?[1-9][0-9]*)$'
        schema['x-mofu-type'] = {
          kind: r.kind,
          ...(r.minimum !== undefined && { minimum: r.minimum }),
          ...(r.maximum !== undefined && { maximum: r.maximum }),
        }
        break
      case 'decimal': {
        const n = r.precision - r.scale
        const whole = n === 0 ? '0' : `(0|[1-9][0-9]{0,${n - 1}})`
        const fraction = r.scale ? `\\.[0-9]{${r.scale}}` : ''
        const input = r.scale ? `(\\.[0-9]{1,${r.scale}}0*)?` : '(\\.0+)?'
        schema.pattern = side !== 'output' ? '^-?0*' + whole + input + '$' : '^-?' + whole + fraction + '$'
        schema['x-mofu-type'] = {
          kind: r.kind, precision: r.precision, scale: r.scale,
          ...(r.minimum !== undefined && { minimum: r.minimum }),
          ...(r.maximum !== undefined && { maximum: r.maximum }),
        }
        break
      }
      case 'instant':
        schema.format = 'date-time'
        if (side === 'output') schema.pattern = '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{9}Z$'
        schema['x-mofu-type'] = { kind: r.kind, precision: 'nanosecond' }
        break
      case 'bytes':
        schema.contentEncoding = 'base64'
        schema.pattern = base64Pattern
        schema['x-mofu-type'] = {
          kind: r.kind,
          ...(r.minLength !== undefined && { minLength: r.minLength }),
          ...(r.maxLength !== undefined && { maxLength: r.maxLength }),
        }
        break
      case 'integer':
        schema.minimum = r.minimum ?? Number.MIN_SAFE_INTEGER
        schema.maximum = r.maximum ?? Number.MAX_SAFE_INTEGER
        break
      case 'number':
        if (r.minimum !== undefined) schema.minimum = r.minimum
        if (r.maximum !== undefined) schema.maximum = r.maximum
        break
      case 'array':
        schema.items = convert(r.items)
        if (r.minItems !== undefined) schema.minItems = r.minItems
        if (r.maxItems !== undefined) schema.maxItems = r.maxItems
        break
      case 'boolean': break
    }
    return schema
  }

  const schema = convert(rule)
  return { $schema, ...schema, ...(definitions.size && { [key]: Object.fromEntries(definitions) }) }
}
