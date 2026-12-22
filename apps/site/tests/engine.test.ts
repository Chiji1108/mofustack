import test from 'node:test'
import assert from 'node:assert/strict'
import { keys, samples } from '../src/play/catalog.ts'
import { declarations } from '../src/play/declarations.ts'
import { run, type RequestData, type View } from '../src/play/engine.ts'
import { infer } from '../src/play/inference.ts'
import { limits } from '../src/play/syntax.ts'
import templates from '../src/generated/templates.json' with { type: 'json' }

const read = (name: string) => (templates as Record<string, string>)[name]!
function check(source: string, view: View = 'validate', data: Partial<RequestData> = {}) {
  return run({ source, view, lang: 'en', input: '{}', model: '', codecs: false, order: false, ...data }, read)
}
function typeOf(source: string) {
  const ans = check(source, 'types')
  assert(ans.type === 'types')
  const result = infer(ans)
  assert(result.type === 'file' && result.text.length > 0)
  return result.text
}
test('each example supports JSON validation, code, codecs, ordering, IR and schema exports', () => {
  for (const key of keys) {
    const { source, value } = samples[key]
    const result = check(source, 'validate', { input: JSON.stringify(value) })
    assert(result.type === 'result')
    assert.deepEqual(result.issues, [], key)
    const ir = check(source, 'ir')
    assert(ir.type === 'file')
    assert.equal(JSON.parse(ir.text).version, 3)
    for (const model of result.models) {
      const file = check(source, 'json', { model })
      assert(file.type === 'file' && file.filename === model + '.schema.json')
      assert.match(JSON.parse(file.text).$schema, /2020-12/)
    }
    for (const lang of ['swift', 'rust', 'cargo', 'kotlin'] as const)
      for (const enabled of [false, true]) {
        const data = { codecs: enabled, order: enabled }
        const file = check(source, lang, data)
        assert(file.type === 'file' && file.text.length > 0, key + ': ' + lang)
        assert.deepEqual(file, check(source, lang, data))
      }
  }
})

test('validation uses real issue codes, typed paths and Japanese messages', () => {
  const result = check(samples.profile.source, 'validate', {
    lang: 'ja',
    input: '{"avatar":"🐾🐾","birthday":null}',
  })
  assert(result.type === 'result')
  assert.deepEqual(
    result.issues.map((i) => [i.code, i.path]),
    [
      ['required', ['name']],
      ['format.emoji', ['avatar']],
      ['not_nullable', ['birthday']],
    ],
  )
  assert.match(result.issues[1]!.message, /絵文字/)
  const nested = check(samples.workshop.source, 'validate', {
    input: JSON.stringify({ ...samples.workshop.value, speakers: [{ name: 'A', email: 'bad' }] }),
  })
  assert(nested.type === 'result')
  assert.deepEqual(nested.issues[0]?.path, ['speakers', 0, 'email'])
  const missing = check(samples.profile.source, 'validate', { input: '{"name":"Aya"}' })
  assert(missing.type === 'result')
  assert.deepEqual(JSON.parse(missing.wire), { name: 'Aya', avatar: '🐾' })
  const malformed = check(samples.profile.source, 'validate', { input: '{"name":' })
  assert(malformed.type === 'result' && malformed.issues.length === 1)
})

test('precision is visible in the model, JSON, and diagnostics', () => {
  const { source, value } = samples.invoice
  const result = check(source, 'validate', { input: JSON.stringify(value) })
  assert(result.type === 'result')
  assert.match(result.value, /18446744073709551615n/)
  assert.deepEqual(JSON.parse(result.wire), {
    ...value,
    amount: '9007199254740993.50',
    paidAt: '2028-02-29T23:00:00.123456789Z',
  })
  const overflow = check(source, 'validate', {
    input: JSON.stringify({ ...value, id: '18446744073709551616', amount: '1.005' }),
  })
  assert(overflow.type === 'result')
  assert.deepEqual(
    overflow.issues.map((i) => i.code),
    ['uint64.range', 'decimal.scale'],
  )
})

test('compiler infers defaulted, branded, numeric and draft fields', () => {
  const profile = typeOf(samples.profile.source)
  assert.match(profile, /avatar: string/)
  assert.match(profile, /avatar\?: string/)
  assert.match(profile, /birthday\?: string/)
  assert.match(typeOf(samples.ticket.source), /TicketFormInput = \{[^}]*count: string/)
  assert.match(typeOf(samples.patch.source), /bio\?: string \| null/)
  assert.match(typeOf(samples.invoice.source), /import type \{ Decimal, Instant \}/)
  const mixed = typeOf('const User = object({ id: int64() })\n const UserInput = object({ user: User })')
  assert.match(mixed, /UserInput2 =/)
})

test('only explicit exports are generated and imports never load modules', () => {
  const decl = `import { text, object } from '@mofustack/schema'
const Title = text().nonempty()
export const Group = object({ name: Title })`
  assert.deepEqual(Object.keys(declarations(decl).values), ['Group'])
  assert.match(typeOf(decl), /name: string/)
  const ans = check('const X = object({\n title: text().positive(),\n})')
  assert(ans.type === 'error' && ans.line === 2)
})
test('the declaration reader rejects executable syntax, implicit globals and unsafe keys', () => {
  for (const source of [
    "import 'external'",
    "import { emoji } from 'another-module'",
    'export default 1',
    "const Test = fetch('/ignored')",
    'const Test = window',
    'const T = (()=>text())()',
    'const T = object({ __proto__: text() })',
    'const T = object({ constructor: text() })',
    'const T = object({ get title(){return text()} })',
    'const T = object({ ["x"]: text() })',
    'const T = object({title:text(),title:text()})',
    'const T = object({ ...other })',
    'const T = text()["nonempty"]()',
    'const T = text().constructor()',
    'const T = text().unknown()',
    'const T = (a = text())',
    'const T = eval("ignored")',
    'const T = /pattern/',
    'const T = text().max(Infinity)',
    'const T = text().max(1e309)',
  ])
    assert.throws(() => declarations(source), source)
})
test('bounds check both text and referenced model expansion', () => {
  const long = 'x'.repeat(limits.source + 1)
  const nested = Array.from({ length: 12 }, (_, i) =>
    i === 0 ? 'const M0 = object({a:text()})' : `const M${i} = object({ a: M${i - 1}, b: M${i - 1} })`,
  ).join('\n')
  assert.throws(() => declarations(long))
  assert.throws(() => declarations(nested), /too large/)
  assert.throws(() =>
    declarations("const X = object({y:text().default('" + 'a'.repeat(limits.literal + 1) + "')})"),
  )
  assert.equal(check(samples.profile.source, 'validate', { input: ' '.repeat(limits.input + 1) }).type, 'error')
})

test('a standalone value can be checked without exporting a native record', () => {
  const scalar = 'const Age = integer().min(0)'
  const result = check(scalar, 'validate', { input: '-1' })
  assert(result.type === 'result')
  assert.equal(result.issues[0]?.code, 'integer.minimum')
  assert.match(typeOf(scalar), /type Age = number/)
  const json = check(scalar, 'json')
  assert(json.type === 'file')
  assert.equal(JSON.parse(json.text).minimum, 0)
  assert.equal(check(scalar, 'rust').type, 'error')
})

test('TypeScript aliases survive a copy from the guides and an export to the CLI', () => {
  const fixture = `import { object, int64, type Infer } from '@mofustack/schema'
import type { Input } from '@mofustack/schema'
// const here is a comment
const Rate = int64().default(-1_000n)
export const Price = object({ rate: Rate })
export type Price = Infer<typeof Price>
type NewPrice = Input<typeof Price>`
  const { moduleText } = declarations(fixture)
  assert.match(moduleText, /type Infer, type Input/)
  assert.match(moduleText, /\nconst Rate =/)
  assert.match(moduleText, /export const Price/)
  assert.match(moduleText, /export type Price =/)
  assert.equal(declarations(moduleText).moduleText, moduleText)
  assert.deepEqual(check(fixture, 'ir'), check(moduleText, 'ir'))
  assert.match(typeOf(fixture), /rate\?: bigint/)
  const multiple = declarations('const A = object({ id: int64() })\nconst B = form(A)')
  assert.match(multiple.moduleText, /import \{ form \} from '@mofustack\/forms'/)
  assert.match(multiple.moduleText, /export const A =/)
  assert.match(multiple.moduleText, /export const B =/)
  assert.equal(declarations(multiple.moduleText).moduleText, multiple.moduleText)
})
test('type syntax cannot introduce new operations or imports', () => {
  for (const suffix of [
    "type Foo = import('module').Foo",
    "import type {Infer} from 'another-module'",
    'type Result = Infer<typeof Missing>',
    'type Result = Input<typeof globalThis.fetch>',
    'const B = text<string>()',
    'const B = object({field: text() as any})',
    'const B: string = text()',
    'declare const B: string',
    'enum Size { Large }',
    'namespace C {}',
  ])
    assert.throws(() => declarations('const Item = object({ name: text() })\n' + suffix), suffix)
})
