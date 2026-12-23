// Compile small independent outputs, where missing or unneeded support is easier to miss than in a full fixture.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { array, base64, bigInteger, hostname, slug, ulid, boolean, bytes, date, dateTime, decimal, email, emoji, enumOf, instant, int64, ipv4, url,
  integer, number, object, text, time, uint64, uuid, variant, DefinitionError } from '@mofustack/schema'
import { form } from '@mofustack/forms'
import { toIR } from '@mofustack/schema/ir'
import { emit } from '../packages/cli/dist/emit/index.js'

const scalars = {
  cropped: text().trimmed().startsWith('@').includes('🐾').endsWith('!'), channel: slug(),
  payload: base64(), ip: ipv4(), address: email(), link: url(), day: date(), host: hostname().min(3).endsWith('.org'), ulid: ulid().brand('LinkId'),
  reaction: emoji(), signed: int64().min(-9223372036854775808n), unsigned: uint64().max(18446744073709551615n),
  big: bigInteger().min(-(10n ** 39n)), money: decimal(10, 2).min('0').max('123.45'), fraction: decimal(1000, 1000),
  clock: instant(), blob: bytes().max(1024), time: time().brand('Slot'), id: text().brand('CustomerId'),
  timestamp: dateTime().brand('Stamp'), uuid: uuid(), currency: enumOf('usd', 'eur'), flag: boolean(), ratio: number(),
}
const initialValues = {
  signed: -9223372036854775808n, unsigned: 18446744073709551615n, big: 10n ** 50n,
  money: '0', fraction: '0.' + '9'.repeat(1000), clock: '0001-01-01T00:00:00Z',
}
const dir = '.build/features'
const run = (program, ...args) => execFileSync(program, args, { stdio: 'inherit' })
const modules = []
const files = { swift: 'Models.swift', kotlin: 'Models.kt', rust: 'models.rs' }
const paths = { swift: tag => `/${tag}.swift`, kotlin: tag => `/kotlin/${tag}.kt`, rust: tag => `/rust/src/${tag}.rs` }

function source(target, tag, models) {
  return emit(toIR(models), [target], { codecs: tag.endsWith('_json'), ordering: true, kotlinPackage: 'dev.test.' + tag }).get(files[target])
}

function add(name, modelsFor) {
  for (const tag of [name + '_native', name + '_json']) {
    for (const target of Object.keys(files)) writeFileSync(dir + paths[target](tag), source(target, tag, modelsFor(target, tag)))
    modules.push(tag)
  }
}

mkdirSync(dir + '/kotlin', { recursive: true })
mkdirSync(dir + '/rust/src', { recursive: true })
for (const [name, field] of Object.entries(scalars)) {
  const initial = Object.hasOwn(initialValues, name) ? { initial: field.default(initialValues[name]) } : {}
  const Item = object({ amount: field, other: field.nullable().optional(), items: array(field.nullable()), ...initial })
  const portable = { Item }
  if (['signed', 'unsigned', 'big', 'money', 'clock', 'ratio'].includes(name)) portable.Editor = form(Item, 'amount')
  if (['reaction', 'host', 'blob'].includes(name)) portable.Editor = form(Item)
  if (name === 'clock') portable.Defaults = object({ time: field.nullable().default(null) })
  add(name, () => portable)
}

// Every name the generator accepts must compile. Start with each type name that its own output refers to.
const note = () => object({ note: text() })
const Sample = object({
  ...scalars, maybe: number().nullable().optional(), several: array(bytes().nullable()), lower: integer(), upper: integer(),
  ...Object.fromEntries(Object.entries(initialValues).map(([name, value]) => [name + 'Default', scalars[name].default(value)])),
}).compare('upper', '>=', 'lower')
const Choice = variant('kind', { blank: object({}), filled: note() })
const everything = { Sample, SamplePatch: Sample.partial(), SampleForm: form(Sample), Choice, Parent: object({ sample: Sample, choice: Choice }) }
add('names', (target, tag) => {
  const code = source(target, tag, everything).replace(/"(?:\\.|[^"\\\n])*"|\/\/.*/g, '')
  const names = [...new Set(code.match(/\b[A-Z][A-Za-z0-9]*\b/g))].filter(name => {
    try { return source(target, tag, { ...everything, [name]: note() }) } catch { return false }
  })
  assert(names.length > 5, target + ' refused nearly every name')
  return { ...everything, ...Object.fromEntries(names.map(name => [name, note()])) }
})

// Then keywords and common members of the three languages as values, tags and fields. Only a few are refused.
const words = `actor any as associatedtype async await boolean break case catch class collect companion const continue copy debug
  decode default defer deinit description do dyn each else encode entries enum equals error extension extern fallthrough false
  fields fileprivate final fn for from fun func guard hash hashCode hashValue if impl import in init inout int interface internal
  into is json let list loop map match missing mod move mut name nil none null object ok open operator option ordinal override
  package parse precedencegroup private protocol pub public raw rawValue read ref repeat result restore rethrows return sameValue
  sameValueAs serialize some static string struct subscript switch this throw throws toJson toString trait true try type typealias
  typeof unit unsafe unsized use val validate validated value values valueOf var vec void when where while wire yield`.split(/\s+/)
const Note = note()
const tagged = payload => names => variant('kind', { ...Object.fromEntries(names.map(name => [name, payload])), filled: Note })
const roles = {
  WordValue: { build: names => enumOf(...names), accepted: ['crate', 'super'], refused: ['self', 'allCases'] },
  WordCase: { build: tagged(Note), accepted: ['crate', 'super', 'allCases'], refused: ['self'] },
  EmptyCase: { build: tagged(object({})), accepted: ['crate', 'super', 'allCases'], refused: ['self'] },
  WordFields: { build: names => object(Object.fromEntries(names.map(name => [name, text().nullable().optional()]))),
    accepted: ['allCases'], refused: ['self', 'super', 'crate'] },
}
for (const { build, refused } of Object.values(roles)) for (const word of refused) {
  assert.throws(() => source('swift', 'probe', { Note, Probe: build([word, 'other']) }), DefinitionError)
}
add('words', () => ({ Note, ...Object.fromEntries(Object.entries(roles).map(([role, { build, accepted }]) => [role, build([...words, ...accepted])])) }))
writeFileSync(dir + '/rust/src/lib.rs', modules.map(tag => `pub mod ${tag};\n`).join(''))
const cargo = readFileSync('tests/native/rust/Cargo.toml', 'utf8').split('[[bin]]')[0]
writeFileSync(dir + '/rust/Cargo.toml', cargo)
copyFileSync('tests/native/rust/Cargo.lock', dir + '/rust/Cargo.lock')
run('cargo', 'clippy', '--quiet', '--manifest-path', dir + '/rust/Cargo.toml', '--locked', '--', '-D', 'warnings')
console.log('Rust ·', modules.length, 'independent modules')
run('gradle', '--console=plain', '-q', '-p', 'tests/native/kotlin', '-Pmode=features', 'compileKotlin')
console.log('Kotlin ·', modules.length, 'independent packages')
for (const tag of modules) run('swiftc', '-swift-version', '6', '-warnings-as-errors', '-typecheck', dir + paths.swift(tag))
console.log('Swift ·', modules.length, 'independent files')
