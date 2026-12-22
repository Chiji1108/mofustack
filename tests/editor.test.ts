import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { API, ModuleKind, ScriptTarget } from 'typescript/sync'

test('the TypeScript language service suggests only applicable constraints and typed keys', () => {
  const schema = resolve('examples/profile/mofu.schema.ts')
  const config = resolve('examples/profile/mofu.config.ts')
  const usage = resolve('examples/profile/main.ts')
  const assignments = resolve('tests/inference.ts')
  const workshop = resolve('examples/workshop/mofu.schema.ts')
  const forms = resolve('tests/forms-types.ts')
  const editor = resolve('examples/workshop/main.ts')
  const values = resolve('tests/value-types.ts')
  const tags = resolve('tests/workshop-types.ts')
  const api = new API()
  try {
    const program = api.createProgram([schema, config, usage, assignments, workshop, editor, forms, values, tags], {
      module: ModuleKind.NodeNext,
      target: ScriptTarget.ES2023,
      strict: true,
      exactOptionalPropertyTypes: true,
      allowImportingTsExtensions: true,
      types: [],
    })
    const service = program.getProject().languageService
    function at(file: string, marker: string, prefix = '') {
      const offset = readFileSync(file, 'utf8').indexOf(prefix + marker)
      assert(offset >= 0, `Could not find "${marker}" in ${file}`)
      const info = service.getCompletionsAtPosition(file, offset + prefix.length)
      assert(info, `No completions for "${marker}" in ${file}`)
      return new Set(info.entries.map(item => item.name))
    }

    const text = at(schema, 'min(1)')
    const integer = at(schema, 'min(0)')
    assert(text.has('length') && !text.has('positive'))
    assert(integer.has('positive') && !integer.has('length'))
    for (const key of ['nullable', 'optional', 'min', 'max']) {
      assert(text.has(key) && integer.has(key))
    }
    assert(at(usage, 'create(').has('safeParse'))
    assert.deepEqual(at(usage, 'bio: null }'), new Set(['age?', 'bio']))
    assert.deepEqual(at(values, "jpy', price:"), new Set(['usd', 'eur', 'jpy']))
    assert.deepEqual(at(tags, "' }", "Venue.create({ kind: '"), new Set(['undecided', 'studio', 'online']))
    assert.deepEqual(at(editor, "room: '2A'"), new Set(['room', 'floor?']))
    assert(at(usage, 'error.').has('error'))
    assert.deepEqual(at(assignments, 'bio: null }'), new Set(['age?', 'bio']))
    assert.deepEqual(at(config, "swift'"), new Set(['json-schema', 'kotlin', 'rust', 'swift']))
    assert.deepEqual(at(forms, "capacity')"), new Set(['capacity']))
    assert.deepEqual(at(workshop, "startsOn')"), new Set(['startsOn']))
    assert.deepEqual(at(editor, 'capacity.validate('), new Set(['capacity', 'title', 'email', 'startsOn', 'endsOn']))
    assert.deepEqual(at(forms, "memo')", "unset('"), new Set(['currency', 'memo']))
    const numeric = ['seats', 'balance', 'sequence', 'reference', 'price', 'ratio', 'createdAt']
    assert.deepEqual(at(forms, "price')"), new Set(numeric))
    assert.deepEqual(at(forms, "title')", "field('"), new Set(['title', 'email', 'capacity', 'startsOn', 'endsOn']))
    assert.deepEqual(at(forms, "reference')"), new Set([
      ...numeric, 'memo', 'title', 'paid', 'id', 'currency', 'day', 'opens', 'ticket',
    ]))
    program.dispose()
  } finally {
    api[Symbol.dispose]()
  }
})
