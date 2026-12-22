import { isDeepStrictEqual } from 'node:util'
import type { Field, Rule, SchemaIR } from '@mofustack/schema/ir'

/** Deliberately limited to the flat Receipt fixture. This never enters the schema or CLI packages. */
export interface Tags {
  version: number
  fields: Record<string, number>
  retired: Record<string, number>
}

interface Column {
  key: string
  sql: 'TEXT' | 'INTEGER' | 'REAL' | 'BLOB'
  proto: 'string' | 'int64' | 'uint64' | 'bool' | 'double' | 'google.protobuf.Timestamp' | 'bytes'
  order: string
  check?: string
}

function column(path: string, key: string, rule: Rule): Column {
  const col = `"${key}"`
  const base = { key, order: col }
  switch (rule.kind) {
    case 'text':
    case 'enum': {
      const order = rule.kind === 'enum' ? col
        : rule.format === 'uuid' || rule.format === 'hostname' ? `lower(${col})`
        : rule.format === 'ulid' ? `upper(${col})`
        : rule.format === 'time' ? `CASE length(${col}) WHEN 5 THEN ${col} || ':00' ELSE ${col} END`
        : rule.format === 'dateTime' ? `CASE length(${col}) WHEN 20 THEN substr(${col},1,19) || '.000Z' ELSE ${col} END`
        : col
      return { key, order, sql: 'TEXT', proto: 'string' }
    }
    case 'emoji': return { ...base, sql: 'TEXT', proto: 'string' }
    case 'boolean': return { ...base, sql: 'INTEGER', proto: 'bool', check: `${col} IN (0,1)` }
    case 'integer': return {
      ...base, sql: 'INTEGER', proto: 'int64',
      check: `${col} BETWEEN ${rule.minimum ?? Number.MIN_SAFE_INTEGER} AND ${rule.maximum ?? Number.MAX_SAFE_INTEGER}`,
    }
    case 'number': return {
      ...base, sql: 'REAL', proto: 'double', check: `abs(${col}) <= 1.7976931348623157e308`,
    }
    case 'int64': return { ...base, sql: 'INTEGER', proto: 'int64' }
    case 'uint64': return { ...base, sql: 'BLOB', proto: 'uint64', check: `length(${col}) = 8` }
    case 'instant': return {
      ...base, sql: 'TEXT', proto: 'google.protobuf.Timestamp', check: `length(${col}) = 30`,
    }
    case 'bytes': return { ...base, sql: 'BLOB', proto: 'bytes' }
    case 'bigInteger':
    case 'decimal': {
      // Validated digits have no leading zeroes and the decimal point is in a fixed position from the end.
      const negative = `substr(${col},1,1) = '-'`
      const order = [
        `CASE WHEN ${negative} THEN -length(${col}) ELSE length(${col}) END`,
        `CASE WHEN ${negative} THEN ${col} END DESC`,
        col,
      ].join(', ')
      return { key, order, sql: 'TEXT', proto: 'string' }
    }
    default: throw new Error(`${path} has no lossless scalar adapter for ${rule.kind}. Define a separate representation.`)
  }
}

function snake(name: string) {
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) throw new Error(`Invalid portable name ${name}`)
  return name.replace(/[A-Z]/g, c => '_' + c.toLowerCase())
}

function checkTags(tags: Tags) {
  if (!Number.isInteger(tags.version) || tags.version < 1 || tags.version > 0xffffffff) throw new Error('Invalid version')
  const names = new Set<string>()
  const numbers = new Set<number>()
  for (const [name, n] of [...Object.entries(tags.fields), ...Object.entries(tags.retired)]) {
    const key = snake(name)
    if (names.has(key) || numbers.has(n)) throw new Error(`Duplicate or reserved field ${name} (#${n})`)
    if (!Number.isInteger(n) || n < 1 || n > 536870911 || (n >= 19000 && n <= 19999)) {
      throw new Error(`Illegal Protobuf number ${n} at ${name}`)
    }
    numbers.add(n)
    names.add(key)
  }
}

export function plan(ir: SchemaIR, tags: Tags) {
  checkTags(tags)
  const roots = new Map(ir.models.map(m => [m.name, m]))
  const base = roots.get('Receipt'), patch = roots.get('ReceiptPatch')
  if (base?.schema.kind !== 'object' || patch?.schema.kind !== 'object' || patch.patchOf !== 'Receipt') {
    throw new Error('The experiment requires Receipt and its ReceiptPatch.')
  }
  function resolve(field: Field) {
    const { name, value } = field
    const rule = value.kind === 'ref' ? roots.get(value.name)?.schema : value
    if (!rule) throw new Error('Unresolved field ' + name)
    const projection = column('Receipt.' + name, snake(name), rule)
    const absent = field.optional && field.default === undefined
    const nullable = !!value.nullable
    return { name, rule, projection, absent, nullable, ...(field.default !== undefined && { default: field.default }) }
  }
  const fields = base.schema.fields.map(resolve)
  const changes = new Set(patch.schema.fields.map(f => f.name))
  const keys = new Set<string>()
  for (const f of fields) {
    for (const name of [f.name, ...(f.nullable ? [f.name + 'Null'] : [])]) {
      if (!Object.hasOwn(tags.fields, name)) throw new Error(`Missing permanent tag for Receipt.${name}`)
      if (keys.has(name)) throw new Error(`Null marker collides with ${name}`)
      keys.add(name)
    }
  }
  for (const name of Object.keys(tags.fields)) if (!keys.has(name)) throw new Error(`Retire tag ${name} explicitly`)
  fields.sort((a, b) => tags.fields[a.name]! - tags.fields[b.name]!)
  const columns: string[] = [], declarations: string[] = []
  for (const { projection: p, absent, nullable } of fields) {
    const key = `"${p.key}"`
    const parts: string[] = [key, p.sql]
    if (!absent && !nullable) parts.push('NOT NULL')
    if (p.key === 'id') parts.push('PRIMARY KEY')
    if (p.check) parts.push(`CHECK (${p.check})`)
    declarations.push(parts.join(' '))
    columns.push(p.key)
    if (absent && nullable) {
      const flag = `"${p.key}_present"`
      declarations.push(`${flag} INTEGER NOT NULL CHECK (${flag} IN (0,1) AND (${flag} = 1 OR ${key} IS NULL))`)
      columns.push(p.key + '_present')
    }
  }
  if (new Set(columns).size !== columns.length) throw new Error('Duplicate SQLite presence column')
  const ddl = `CREATE TABLE receipts (\n  ${declarations.join(',\n  ')}\n) STRICT;\n`
  const insert = `INSERT INTO receipts (${columns.map(c => '"' + c + '"').join(', ')})\nVALUES (${columns.map(c => ':' + c).join(', ')});\n`

  function message(patch: boolean) {
    const members: string[] = []
    const reserve = { ...tags.retired }
    for (const { name, nullable, projection: { key, proto } } of fields) {
      if (patch && !changes.has(name)) {
        reserve[name] = tags.fields[name]!
        if (nullable) reserve[name + 'Null'] = tags.fields[name + 'Null']!
        continue
      }
      const field = `${proto} ${key} = ${tags.fields[name]};`
      if (nullable) {
        members.push(`oneof ${key}_state {\n    ${field}\n    google.protobuf.NullValue ${key}_null = ${tags.fields[name + 'Null']};\n  }`)
      } else members.push((proto.startsWith('google.') ? '' : 'optional ') + field)
    }
    const entries = Object.entries(reserve).sort((a, b) => a[1] - b[1])
    if (entries.length) {
      members.unshift('reserved ' + entries.map(([, n]) => n).join(', ') + ';',
        'reserved ' + entries.map(([k]) => JSON.stringify(snake(k))).join(', ') + ';')
    }
    return `message ${patch ? 'ReceiptChange' : 'ReceiptRow'} {\n  ${members.join('\n  ')}\n}`
  }

  // Both descriptors must be loadable by a process testing old and new clients.
  const suffix = tags.version === 1 ? '' : '.v' + tags.version
  const proto = `syntax = "proto3";

package mofu.lab${suffix};
option java_multiple_files = true;
option java_package = "dev.mofustack.interop${suffix}";
option java_outer_classname = "ReceiptWire";

import "google/protobuf/struct.proto";
import "google/protobuf/timestamp.proto";

${message(false)}

${message(true)}

message Transfer {
  optional uint32 version = 1;
  repeated ReceiptRow rows = 2;
  repeated ReceiptChange patches = 3;
}
`
  const contract = {
    version: tags.version, retired: tags.retired,
    fields: fields.map(({ name, projection, ...rest }) => ({
      name, tag: tags.fields[name]!, ...(rest.nullable && { nullTag: tags.fields[name + 'Null']! }),
      ...rest, patch: changes.has(name), sql: projection.sql, proto: projection.proto,
    })),
    checks: base.schema.checks ?? [],
  }
  const orderBy = new Map(fields.map(f => {
    const prefix = f.absent && f.nullable ? `"${f.projection.key}_present", ` : ''
    return [f.name, prefix + f.projection.order] as const
  }))
  return { ddl, insert, proto, contract, orderBy }
}

export type Contract = ReturnType<typeof plan>['contract']

/** Conservative checks for this experiment. Reusing numbers for a new meaning is always a migration. */
export function checkEvolution(prev: Contract, next: Contract) {
  if (isDeepStrictEqual(prev, next)) return
  if (next.version <= prev.version) throw new Error('Bump the transfer version before changing the contract')
  if (!isDeepStrictEqual(prev.checks, next.checks)) {
    throw new Error('A change to model checks needs an explicit migration of existing values')
  }
  const active = new Map(next.fields.map(f => [f.name, f]))
  for (const [name, n] of Object.entries(prev.retired)) {
    if (next.retired[name] !== n) throw new Error(`Keep the retired name and number for ${name}`)
  }
  for (const f of prev.fields) {
    const now = active.get(f.name)
    if (!now) {
      if (next.retired[f.name] !== f.tag || next.retired[f.name + 'Null'] !== f.nullTag) {
        throw new Error(`Reserve every removed name and number for ${f.name}`)
      }
    } else if (!isDeepStrictEqual(f, now)) {
      throw new Error(`Receipt.${f.name} changed its contract. Use a new tag and an explicit migration.`)
    }
  }
  for (const f of next.fields) {
    if (!prev.fields.some(p => p.name === f.name) && !f.absent) {
      throw new Error(`Receipt.${f.name} needs a backfill before it can be required.`)
    }
  }
}
