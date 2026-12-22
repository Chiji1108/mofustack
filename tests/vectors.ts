import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { json, type OutputParser, type Parser, type Schema } from '@mofustack/schema'
import * as models from './fixtures/mofu.schema.ts'
import profileCases from './vectors.json' with { type: 'json' }
import workshopCases from './workshop-vectors.json' with { type: 'json' }
import formCases from './form-vectors.json' with { type: 'json' }

import textCases from './text-vectors.json' with { type: 'json' }
import { emojiCases } from './unicode/cases.ts'
import valueCases from './values/vectors.json' with { type: 'json' }

const data = { ...profileCases, ...workshopCases, ...formCases, ...valueCases, ...emojiCases, ...textCases }

const declarations = { ...models, StoredJournal: models.Journal.output }
export const suites = Object.entries(declarations).map(([model, schema]) => {
  assert(Object.hasOwn(data, model))
  return { model, schema, cases: data[model as keyof typeof data].map(row => {
    const wire = 'wire' in row ? row.wire : JSON.stringify(row.input)
    const input: unknown = JSON.parse(wire)
    const expected = 'issues' in row ? { issues: row.issues } : { value: 'output' in row ? row.output : JSON.parse(JSON.stringify(input)) }
    return { id: row.id, wire, input, expected }
  }) }
})

// Supplement the fixed, independently specified vectors with a cross-language consistency check.
// JSON.stringify deliberately drops undefined to exercise missing keys.
export function profileMatrix() {
  const names = [undefined, null, false, 5, '', 'X', 'x'.repeat(50), '🐾'.repeat(51), '\u0000', [], {}]
  const ages = [
    undefined, null, false, true, {}, [], '', 1.5, -1, 0, 1, 149, 150, 151, 0.1,
    Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 2 ** 53, -(2 ** 53),
    1e25, 1e-8, 0.9999999999999999, Number.MIN_VALUE,
  ]
  const bios = [undefined, null, 1, false, '', '猫', 'a'.repeat(499) + '🐾', '🐾'.repeat(501), [], {}]
  const rows = []
  for (const name of names) for (const age of ages) for (const bio of bios) {
    const extra = rows.length % 17 === 0 ? { 'z🐾': 0, x: 1 } : {}
    const wire: string = JSON.stringify({ bio, age, name, ...extra })
    const result = models.Profile['~standard'].validate(JSON.parse(wire))
    const expected = result.issues
      ? { issues: result.issues.map(({ message: _, ...issue }) => issue) }
      : { value: result.value }
    rows.push({ id: wire, wire, expected })
  }
  return rows
}

// Mutate one position at a time so every delimiter and digit sees the same invalid and valid alphabets.
export function formatMatrix() {
  const seeds = {
    payload: '+A/9EA==',
    address: '192.168.0.254',
    domain: 'store.my-host.org',
    label: 'my-project-123',
    ref: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
    mail: 'a+b.c@my-host.org',
    site: 'https://a.co:8080/x%20y?q=a#z',
    key: '10000000-0000-4000-b000-000000000001',
    day: '2000-02-29',
    clock: '23:59:01',
    instant: '2028-02-29T12:34:56.789Z',
  }
  const cases = new Set<string>()
  for (const [key, seed] of Object.entries(seeds)) {
    for (let i = 0; i <= seed.length; i++) {
      for (const replacement of ['', '0', '9', 'Z', 'F', ':', '.', '@', '=', '+', '/', '-', '#', '%', ' ', '\n', '猫', '🐾']) {
        const value = seed.slice(0, i) + replacement + seed.slice(i + 1)
        cases.add(JSON.stringify({ [key]: value }))
      }
    }
  }
  for (const n of [1, 2, 3, 4, 5, 63, 64, 65, 252, 253, 254, 255]) {
    const label = 'a'.repeat(n)
    cases.add(JSON.stringify({ mail: label + '@x.co', site: 'http://' + label }))
  }
  for (const host of ['0.0.0.0', '192.168.0.01', '127.0.0.1', '255.255.255.255', '0.0.0.256',
    'localhost', 'ch.example', 'a..com', '.com', 'com.', 'x-y.z', '-x.y']) {
    for (const port of ['', ':', ':00001', ':0', ':1', ':65535', ':65536', ':+1', ':1:2']) {
      cases.add(JSON.stringify({ mail: 'a@' + host, site: 'HTTP://' + host + port }))
    }
  }
  return Array.from(cases, wire => {
    const result = models.Formats['~standard'].validate(JSON.parse(wire))
    const expected = result.issues
      ? { issues: result.issues.map(({ message: _, ...issue }) => issue) }
      : { value: result.value }
    return { id: wire, wire, expected }
  })
}

// Each generated backend must agree even on invalid strings and when the ISO date changes in UTC.
export function valueMatrix() {
  const codec = json(models.ExactValues)
  const cases = new Set<string>()
  const seeds = {
    at: '2000-02-29T23:59:59.123456789+09:30',
    price: '-099.900',
    bin: 'A/8A/w==',
    i: '-9223372036854775808',
    u: '18446744073709551615',
    huge: '-101010101010001000010000010000001000000001',
  }
  for (const [key, seed] of Object.entries(seeds)) {
    for (let i = 0; i <= seed.length; i++) {
      for (const replacement of ['', '0', '9', 'Z', ':', '.', '=', '+', '-', '/', ' ', '\n', '０', '●']) {
        const value = seed.slice(0, i) + replacement + seed.slice(i + 1)
        cases.add(JSON.stringify({ [key]: value }))
      }
    }
  }
  // Test both sides of every leap rule in one Gregorian cycle. A separate UTC fixture supplies the oracle.
  for (let year = 1600; year < 2000; year++) {
    for (const [date, offset] of [['03-01T00:00:00', '+05:45'], ['12-31T23:59:59', '-03:30']] as const) {
      const local = year + '-' + date
      const at = local + '.000000001' + offset
      const minutes = offset.startsWith('+') ? 345 : -210
      const utc = new Date(Date.parse(local + 'Z') - minutes * 60_000).toISOString().slice(0, 19)
      assert.equal(codec.decode({ at }).at, utc + '.000000001Z')
      cases.add(JSON.stringify({ at }))
    }
  }
  for (let n = 0; n < 256; n++) {
    const bytes = Buffer.from([n, 255 - n, n ^ 85, n ^ 170, n]).subarray(0, n % 5 + 1)
    cases.add(JSON.stringify({ bin: bytes.toString('base64') }))
  }
  return Array.from(cases, wire => {
    const result = codec.safeDecode(JSON.parse(wire))
    const expected = result.success ? { value: codec.encode(result.data) } :
      { issues: result.error.issues.map(({ message: _, ...issue }) => issue) }
    return { id: wire, wire, expected }
  })
}

export function verifyTypeScript(dir: string) {
  // The projection describes wire structure. A generic validator ignores the Mofu annotations.
  const ajv = new Ajv2020({ strict: true, validateFormats: false })
  for (const name of ['x-mofu-checks', 'x-mofu-format', 'x-mofu-brand', 'x-mofu-type', 'x-mofu-text']) ajv.addKeyword(name)
  assert.deepEqual(suites.map(s => s.model).sort(), Object.keys(data).sort())
  for (const { model, schema, cases } of suites) {
    const wire = 'rule' in schema ? json<Schema<unknown> | OutputParser<unknown>>(schema) : undefined
    // A form consumes raw controls and produces its base model, including exact domain values.
    const output = wire ?? ('model' in schema ? json<Schema<unknown>>(schema.model) : undefined)
    const parser: Parser<unknown> = wire?.decoder ?? schema
    const validate = wire ? ajv.compile(model === 'StoredJournal' ? wire.schema.input()
      : JSON.parse(readFileSync(`${dir}/${model}.schema.json`, 'utf8'))) : null
    const validateOutput = wire ? ajv.compile(wire['~standard'].jsonSchema.output({ target: 'draft-2020-12' })) : null
    assert.equal(new Set(cases.map(c => c.id)).size, cases.length)
    for (const { id, input, expected } of cases) {
      const label = model + ' / ' + id
      const result = parser.safeParse(input)
      const standard = parser['~standard'].validate(input)
      if (result.success) {
        const encoded = output ? output.stringify(result.data) : JSON.stringify(result.data)
        if (validateOutput) assert.equal(validateOutput(JSON.parse(encoded)), true, `Output JSON Schema / ${label} / ${ajv.errorsText(validateOutput.errors)}`)
        assert.deepEqual({ value: JSON.parse(encoded) }, expected, label)
        assert.deepEqual(standard, { value: result.data }, label)
        if (wire) {
          assert.deepEqual(wire.parse(encoded), result.data, label)
          if ('output' in schema) assert.deepEqual(json<OutputParser<unknown>>(schema.output).parse(encoded), result.data, label)
          assert.deepEqual(schema['~standard'].validate(result.data), standard, label)
        }
      } else {
        const issues = result.error.issues.map(({ message, ...rest }) => {
          assert(message.length > 0)
          return rest
        })
        assert.deepEqual({ issues }, expected, label)
        assert.deepEqual(standard, { issues: result.error.issues }, label)
      }
      if (!validate) continue
      const accepted = validate(input)
      const annotated = !result.success && result.error.issues.every(issue =>
        issue.code.startsWith('compare.') || issue.code.startsWith('format.') ||
        ['text.trimmed', 'text.startsWith', 'text.endsWith', 'text.includes'].includes(issue.code))
      // Exact scalar constraints extend the JSON vocabulary. Some have structural patterns too.
      const exact = !result.success && result.error.issues.some(issue =>
        /^(decimal|instant|int64|uint64|wide|bytes)\.|^integer\.syntax$/.test(issue.code))
      if (!annotated && !exact) assert.equal(accepted, result.success, `JSON Schema / ${label} / ${ajv.errorsText(validate.errors)}`)
    }
  }
}
