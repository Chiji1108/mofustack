// Compile small independent outputs, where missing or unneeded support is easier to miss than in a full fixture.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { array, base64, bigInteger, hostname, slug, ulid, boolean, bytes, date, dateTime, decimal, email, emoji, enumOf, instant, int64, ipv4, url,
  number, object, text, time, uint64, uuid } from '@mofustack/schema'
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
mkdirSync(dir + '/kotlin', { recursive: true })
mkdirSync(dir + '/rust/src', { recursive: true })
for (const [name, field] of Object.entries(scalars)) {
  const initial = Object.hasOwn(initialValues, name) ? { initial: field.default(initialValues[name]) } : {}
  const Item = object({ amount: field, other: field.nullable().optional(), items: array(field.nullable()), ...initial })
  const portable = { Item }
  if (['signed', 'unsigned', 'big', 'money', 'clock', 'ratio'].includes(name)) portable.Editor = form(Item, 'amount')
  if (['reaction', 'host', 'blob'].includes(name)) portable.Editor = form(Item)
  if (name === 'clock') portable.Defaults = object({ time: field.nullable().default(null) })
  const ir = toIR(portable)
  for (const codecs of [false, true]) {
    const tag = name + (codecs ? '_json' : '_native')
    const files = emit(ir, ['swift', 'kotlin', 'rust'], { codecs, ordering: true, kotlinPackage: 'dev.test.' + tag })
    writeFileSync(dir + '/' + tag + '.swift', files.get('Models.swift'))
    writeFileSync(dir + '/kotlin/' + tag + '.kt', files.get('Models.kt'))
    writeFileSync(dir + '/rust/src/' + tag + '.rs', files.get('models.rs'))
    modules.push('pub mod ' + tag + ';')
  }
}
writeFileSync(dir + '/rust/src/lib.rs', modules.join('\n') + '\n')
const cargo = readFileSync('tests/native/rust/Cargo.toml', 'utf8').split('[[bin]]')[0]
writeFileSync(dir + '/rust/Cargo.toml', cargo)
copyFileSync('tests/native/rust/Cargo.lock', dir + '/rust/Cargo.lock')
run('cargo', 'clippy', '--quiet', '--manifest-path', dir + '/rust/Cargo.toml', '--locked', '--', '-D', 'warnings')
console.log('Rust ·', modules.length, 'independent modules')
run('gradle', '--console=plain', '-q', '-p', 'tests/native/kotlin', '-Pmode=features', 'compileKotlin')
console.log('Kotlin ·', modules.length, 'independent packages')
for (const name of Object.keys(scalars)) {
  for (const mode of ['native', 'json']) {
    run('swiftc', '-swift-version', '6', '-warnings-as-errors', '-typecheck', dir + '/' + name + '_' + mode + '.swift')
  }
}
console.log('Swift ·', modules.length, 'independent files')
