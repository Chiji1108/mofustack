import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { examples } from './guide.ts'

const read = (path: string) => readFileSync(path, 'utf8')

function snapshot(dir: string) {
  return Object.fromEntries(readdirSync(dir).sort().map(file => {
    const path = join(dir, file)
    const stat = statSync(path, { bigint: true })
    return [file, stat.isDirectory() ? stat.mtimeNs : [stat.mtimeNs, read(path)]]
  }))
}

function project(t: TestContext, install = false, forms = false) {
  mkdirSync('.build', { recursive: true })
  const cwd = mkdtempSync(resolve('.build', 'project with spaces-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}')
  if (install) {
    const npm = (...args: string[]) => execFileSync('npm',
      [...args, '--offline', '--ignore-scripts', '--no-fund', '--no-audit'], { cwd, encoding: 'utf8' })
    function installPackage(name: 'schema' | 'cli' | 'forms') {
      const archive = npm('pack', '--silent', resolve('packages/' + name)).trim()
      assert(archive.startsWith('mofustack-' + name + '-') && archive.endsWith('.tgz'))
      npm('install', name === 'cli' ? '--save-dev' : '--save-prod', './' + archive)
    }
    installPackage('schema')
    assert.deepEqual(readdirSync(join(cwd, 'node_modules/@mofustack')), ['schema'])
    const probe = `
      import { object, text } from '@mofustack/schema'
      const Name = object({ name: text().nonempty() })
      process.stdout.write(Name.parse({ name: 'Ada' }).name)
    `
    assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { cwd, encoding: 'utf8' }), 'Ada')
    if (forms) installPackage('forms')
    installPackage('cli')
    // The lock must be usable by a fresh consumer with no link flags or registry access.
    npm('ci')
    npm('ls', '--all')
  }
  const executable = install ? join(cwd, 'node_modules/.bin/mofu') : resolve('packages/cli/bin/mofu.mjs')
  function cli(expected: number, ...args: string[]) {
    const result = spawnSync(process.execPath, [executable, ...args], { cwd, encoding: 'utf8' })
    assert.equal(result.status, expected, [args.join(' '), result.stderr, result.stdout].join('\n'))
    return result.stdout + result.stderr
  }
  const dir = join(cwd, 'generated')
  const schema = join(cwd, 'mofu.schema.ts')
  const config = join(cwd, 'mofu.config.ts')
  return { cwd, cli, dir, schema, config }
}

test('uppercase codes keep wire spelling, portable defaults and distinct native members', t => {
  const { cli, dir, schema, config } = project(t)
  const declaration = `import { object, enumOf } from '@mofustack/schema'
export const Quote = object({ currency: enumOf('USD', 'EUR', 'JPY').default('USD') })
`
  writeFileSync(schema, declaration)
  writeFileSync(config, 'export default { ordering: true }')
  cli(0, 'generate')
  const swift = read(join(dir, 'Models.swift'))
  const kotlin = read(join(dir, 'Models.kt'))
  const rust = read(join(dir, 'models.rs'))
  assert.match(swift, /case usd = "USD", eur = "EUR", jpy = "JPY"/)
  assert.match(swift, /QuoteCurrency\.usd/)
  assert.match(kotlin, /USD\("USD"\)/)
  assert.match(kotlin, /QuoteCurrency\.USD/)
  assert.match(rust, /serde\(rename = "USD"\)/)
  assert.match(rust, /QuoteCurrency::Usd/)
  assert.match(rust, /Self::Usd => "USD"/)
  const wire = JSON.parse(read(join(dir, 'Quote.schema.json'))).properties.currency
  assert.deepEqual(wire.enum, ['USD', 'EUR', 'JPY'])
  assert.equal(wire.default, 'USD')
  const before = snapshot(dir)
  for (const [value, problem] of [['usd', /QuoteCurrency needs distinct/], ['SELF', /QuoteCurrency cannot use "self"/],
    ['allCases', /QuoteCurrency cannot use "allCases"/]] as const) {
    writeFileSync(schema, declaration.replace('EUR', value))
    assert.match(cli(2, 'generate'), problem)
    assert.deepEqual(snapshot(dir), before)
  }
})

test('empty project, local installation, no external runtime packages, deterministic outputs', t => {
  const { cli, dir, cwd, schema, config } = project(t, true)
  assert.deepEqual(readdirSync(join(cwd, 'node_modules')).filter(x => !x.startsWith('.')), ['@mofustack'])
  const installed = join(cwd, 'node_modules/@mofustack')
  assert.deepEqual(readdirSync(installed).sort(), ['cli', 'schema'])
  assert.equal(JSON.parse(read(join(installed, 'schema/package.json'))).dependencies, undefined)
  cli(0, 'init')
  assert.equal(read(schema), read('examples/profile/mofu.schema.ts'))
  assert(read('README.md').includes(read(schema)), 'Keep the README Profile in sync with mofu init.')
  assert.equal(read(config), read('examples/profile/mofu.config.ts'))
  const before = snapshot(cwd)
  assert.match(cli(2, 'init'), /already exists/)
  assert.match(cli(1, 'generate', '--check'), /missing +generated\/schema.ir.json/)
  assert(!existsSync(dir))
  assert.deepEqual(snapshot(cwd), before)

  cli(0, 'generate')
  const files = snapshot(dir)
  const inputs = snapshot(cwd)
  const example = 'examples/profile/generated'
  assert.deepEqual(Object.keys(files), readdirSync(example).sort())
  for (const name of Object.keys(files)) assert.equal(read(join(dir, name)), read(join(example, name)))
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  assert.deepEqual(snapshot(dir), files)
  assert.deepEqual(snapshot(cwd), inputs)

  execFileSync(resolve('node_modules/.bin/tsc'), [
    '--ignoreConfig', '--target', 'ES2023', '--module', 'NodeNext', '--exactOptionalPropertyTypes',
    '--strict', '--declaration', '--outDir', 'dist', 'mofu.schema.ts',
  ], { cwd })
  const declaration = read(join(cwd, 'dist/mofu.schema.d.ts'))
  assert(!declaration.includes('/dist/'))
  writeFileSync(join(cwd, 'consumer.ts'), `
    import { Profile } from './dist/mofu.schema.js'
    const value: Profile = { name: 'Ada', bio: null }
    const age: number | undefined = value.age
    const bio: string | null = Profile.parse(value).bio
    // @ts-expect-error The emitted declaration preserves the required key
    const invalid: Profile = { name: 'Ada' }
    // @ts-expect-error An omitted field is distinct from null
    const invalidAge: Profile = { name: 'Ada', bio, age: null }
    Profile.fields.name.validate(value.name)
  `)
  execFileSync(resolve('node_modules/.bin/tsc'), [
    '--ignoreConfig', '--target', 'ES2023', '--module', 'NodeNext', '--exactOptionalPropertyTypes',
    '--strict', '--noEmit', 'consumer.ts',
  ], { cwd, stdio: 'inherit' })
  const value = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import { Profile } from './dist/mofu.schema.js'; process.stdout.write(JSON.stringify(Profile.parse({ name: 'a', bio: null })))",
  ], { cwd, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(value), { name: 'a', bio: null })
})

test('check reports every changed and missing file without touching inputs, outputs or neighbors', t => {
  const { cli, dir, cwd, schema } = project(t)
  cli(0, 'init')
  cli(0, 'generate')
  const original = snapshot(dir)
  writeFileSync(join(dir, 'Models.kt'), '// intentionally stale')
  rmSync(join(dir, 'models.rs'))
  writeFileSync(join(dir, 'notes.txt'), 'mine')
  const stale = snapshot(dir)
  const inputs = snapshot(cwd)
  const message = cli(1, 'generate', '--check')
  assert.match(message, /stale +generated\/Models.kt/)
  assert.match(message, /missing +generated\/models.rs/)
  assert.match(message, /mofu generate/)
  assert.deepEqual(snapshot(cwd), inputs)
  assert.deepEqual(snapshot(dir), stale)
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  const after = snapshot(dir)
  assert.deepEqual(after['Models.swift'], original['Models.swift'])
  assert.deepEqual(after['notes.txt'], stale['notes.txt'])
  assert.deepEqual(after['schema.ir.json'], original['schema.ir.json'])

  writeFileSync(schema, read(schema).replace('max(150)', 'max(128)'))
  const changed = cli(1, 'generate', '--check')
  // A different age limit changes every validation artifact but leaves Rust dependencies alone.
  for (const file of Object.keys(original)) assert.equal(changed.includes(file), file !== 'Cargo.toml', file)
  assert.deepEqual(snapshot(dir), after)
  cli(0, 'generate')
  assert.deepEqual(snapshot(dir)['Cargo.toml'], original['Cargo.toml'])
  assert.match(read(join(dir, 'Models.swift')), /max: 128/)
  assert.match(read(join(dir, 'Models.kt')), /max = 128L/)
  assert.match(read(join(dir, 'models.rs')), /Some\(128\)/)
  cli(0, 'generate', '--check')
})

test('target changes identify obsolete files and preserve unrelated files and edits', t => {
  const { cli, dir, config } = project(t)
  cli(0, 'init')
  rmSync(config)
  cli(0, 'generate')
  writeFileSync(config, "export default { targets: ['swift'] }")
  writeFileSync(join(dir, 'keep.txt'), 'x')
  writeFileSync(join(dir, 'Models.kt'), 'edited')
  const before = snapshot(dir)
  assert.match(cli(1, 'generate', '--check'), /obsolete +generated\/Models.kt/)
  assert.match(cli(2, 'generate'), /local edits/)
  assert.deepEqual(snapshot(dir), before)
  rmSync(join(dir, 'Models.kt'))
  cli(0, 'generate')
  assert.deepEqual(readdirSync(dir).sort(), ['.mofu.json', 'Models.swift', 'keep.txt', 'schema.ir.json'])
  cli(0, 'generate', '--check')
  writeFileSync(join(dir, 'models.rs'), 'mine')
  rmSync(config)
  assert.match(cli(2, 'generate'), /unrelated file/)
  assert.equal(read(join(dir, 'models.rs')), 'mine')
})

test('Rust output carries precision features only where needed and respects user-managed manifests', t => {
  const { cli, schema, config, dir } = project(t)
  const manifest = join(dir, 'Cargo.toml')
  const configure = (settings: object) => writeFileSync(config, 'export default ' + JSON.stringify({ targets: ['rust'], ...settings }))
  configure({})
  writeFileSync(schema, "import { object, text } from '@mofustack/schema'; export const Item = object({ name: text() })")
  cli(0, 'generate')
  assert.match(read(manifest), /name = "mofu-models"/)
  assert.match(read(manifest), /publish = false/)
  assert.match(read(manifest), /serde_json = "1"/)
  assert.doesNotMatch(read(manifest), /float_roundtrip/)
  writeFileSync(schema, "import { array, object, number } from '@mofustack/schema'; export const Item = object({ readings: array(number().nullable()) })")
  assert.match(cli(1, 'generate', '--check'), /stale +generated\/Cargo.toml/)
  cli(0, 'generate')
  assert.match(read(manifest), /float_roundtrip/)
  assert.match(read(join(dir, 'models.rs')), /float_roundtrip/)
  const before = snapshot(dir)
  for (const rustCrate of ['owner/name', 'crate', 'serde_json', 'abc"\n[workspace]', '1abc', '', false]) {
    configure({ rustCrate })
    assert.match(cli(2, 'generate'), /rustCrate/)
    assert.deepEqual(snapshot(dir), before)
  }
  configure({ codecs: false, rustCrate: 'sensor-values' })
  cli(0, 'generate')
  assert.match(read(manifest), /name = "sensor-values"/)
  assert.doesNotMatch(read(manifest), /serde|dependencies/)
  configure({ rustCrate: null })
  assert.match(cli(1, 'generate', '--check'), /obsolete +generated\/Cargo.toml/)
  cli(0, 'generate')
  assert(!existsSync(manifest))
  assert.match(read(join(dir, 'models.rs')), /float_roundtrip/)
  writeFileSync(manifest, '[package]\nname = "existing"\n')
  configure({})
  assert.match(cli(2, 'generate'), /unrelated file.*Cargo.toml/)
  assert.equal(read(manifest), '[package]\nname = "existing"\n')
})

test('invalid declarations and configuration fail before output with actionable diagnostics', t => {
  const { cli, cwd, dir, schema, config } = project(t)
  cli(0, 'init')
  assert.match(cli(0, '--help'), /codecs: false/)
  const original = read(schema)
  const invalid = [
    ['max(150)', 'max(-1)', /mofu.schema.ts:5:\d+.*minimum.*maximum/],
    ['const Profile', 'const String', /conflicts with another type/],
    ['name:', '"invalid-key":', /Profile.invalid-key.*lowerCamelCase/],
    ['name:', 'fooBar: text(), fooBAR:', /snake_case/],
    ['name:', 'name: 3, other:', /name.*Mofu schema/],
    ['name: text()', 'name: text().email()', /mofu.schema.ts:4:.*import email.*email\(\)/i],
    ['name: text()', 'name: text({ minLength: 3 })', /mofu.schema.ts:4:.*text\(\).*chain/i],
    ['optional()', 'optional(false)', /optional\(\) takes no arguments/],
    ['min(1)', 'min()', /min\(\) expects one/],
    ['.optional()', '.default(151)', /mofu.schema.ts:5:.*invalid default.*150/],
  ] as const
  for (const [from, to, problem] of invalid) {
    writeFileSync(schema, original.replace(from, to))
    assert.match(cli(2, 'generate'), problem)
  }
  writeFileSync(join(cwd, 'member info.ts'), original.replace('max(150)', 'max(-1)'))
  writeFileSync(schema, "export { Profile } from './member info.ts'")
  assert.match(cli(2, 'generate'), /member info.ts:5:\d+.*minimum.*maximum/)
  writeFileSync(schema, original)
  writeFileSync(config, "export default { target: 'swift' }")
  assert.match(cli(2, 'generate'), /mofu.config.ts.*Invalid config\n.*target.*unknown_key/)
  writeFileSync(config, "export default { targets: ['swft'] }")
  assert.match(cli(2, 'generate'), /swft.*swift/)
  assert.match(cli(2, 'generate', '--chek'), /Unknown option/)
  assert.match(cli(2, 'generate', '--config', 'other.ts'), /other.ts.*Config file missing/)
  writeFileSync(config, 'export const targets = []')
  assert.match(cli(2, 'generate'), /export default defineConfig/)
  assert(!existsSync(dir))
})

test('declarations load with the package type and import paths their app already uses', t => {
  const { cli, cwd, dir, schema } = project(t)
  writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"commonjs"}')
  mkdirSync(join(cwd, 'models'))
  const write = (file: string, source: string) => writeFileSync(join(cwd, 'models', file), source)
  write('index.ts', "export { Order } from './order'\nexport { Status } from './status.js'")
  write('order.ts', "import { object } from '@mofustack/schema'\nimport { Status } from './status.js'\nexport const Order = object({ status: Status })")
  write('status.ts', "import { enumOf } from '@mofustack/schema'\nexport const Status = enumOf('draft', 'paid')")
  writeFileSync(schema, "export * from './models'")
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  assert.match(read(join(dir, 'Models.swift')), /public var status: Status/)
  write('order.ts', "export { Order } from './missing'")
  assert.match(cli(2, 'generate'), /Cannot find module .*models\/missing' imported from .*order\.ts/)
})

test('a custom config can select only IR and resolves files relative to itself', t => {
  const { cli, cwd } = project(t)
  const app = join(cwd, 'app')
  mkdirSync(app)
  writeFileSync(join(app, 'settings.ts'), "export default { schema: './models.ts', outDir: 'out', targets: [] }")
  writeFileSync(join(app, 'models.ts'), read('examples/profile/mofu.schema.ts'))
  cli(0, 'generate', '--config', 'app/settings.ts')
  assert.deepEqual(readdirSync(join(app, 'out')).sort(), ['.mofu.json', 'schema.ir.json'])
  assert.equal(read(join(app, 'out/schema.ir.json')), read('examples/profile/generated/schema.ir.json'))
  cli(0, 'generate', '--config', 'app/settings.ts', '--check')
  writeFileSync(join(app, 'out/.mofu.json'), '{')
  const before = snapshot(join(app, 'out'))
  assert.match(cli(2, 'generate', '--config', 'app/settings.ts', '--check'), /Invalid .mofu.json/)
  assert.deepEqual(snapshot(join(app, 'out')), before)
})

test('an IR document alone can reproduce every output without running the original TypeScript', t => {
  const { cli, cwd, dir, config, schema } = project(t)
  const example = 'examples/profile/generated'
  const input = join(cwd, 'contract.ir.json')
  const original = read(join(example, 'schema.ir.json'))
  writeFileSync(input, original)
  writeFileSync(config, "export default { schema: 'contract.ir.json' }")
  assert(!existsSync(schema))
  cli(0, 'generate')
  assert.equal(read(input), original)
  for (const file of readdirSync(example)) assert.equal(read(join(dir, file)), read(join(example, file)))
  const generated = snapshot(dir)
  writeFileSync(input, original.replace('"version": 3', '"version": 99'))
  assert.match(cli(2, 'generate'), /contract.ir.json.*IR.version/)
  writeFileSync(input, original.replace('"maxLength": 50', '"format": "phone"'))
  assert.match(cli(2, 'generate'), /format.*Unsupported/)
  writeFileSync(config, "export default { schema: 'generated/schema.ir.json' }")
  assert.match(cli(2, 'generate'), /overwritten.*outDir/)
  assert.deepEqual(snapshot(dir), generated)
})

test('schemas loaded through different copies of the same package retain refs, forms and patches', t => {
  const { cli, cwd, schema, dir } = project(t, true, true)
  const another = resolve('packages/schema/dist/index.js')
  writeFileSync(schema, `
    import { object, text } from '@mofustack/schema'
    import { form } from '@mofustack/forms'
    import { object as shared, integer, array, variant } from '${another}'
    export const Seat = shared({ count: integer().min(1) })
    export const SeatForm = form(Seat)
    export const SeatPatch = Seat.partial()
    export const Row = object({ seat: Seat.nullable(), age: integer().optional(), active: integer().default(1) })
    export const Group = shared({ rows: array(Row), mode: variant('kind', { row: Row, seat: Seat }) })
  `)
  cli(0, 'generate')
  const emitted = read(join(dir, 'schema.ir.json'))
  assert.match(emitted, /"patchOf": "Seat"/)
  assert.match(emitted, /"model": "Seat"/)
  assert.match(emitted, /"kind": "ref",\s*"nullable": true,\s*"name": "Seat"/)
  assert(!emitted.includes(cwd))
  cli(0, 'generate', '--check')
})

test('a rich IR round-trips independent of TypeScript, and custom packages and optional codecs stay deterministic', t => {
  const { cli, cwd, config, dir } = project(t)
  const input = resolve('examples/workshop/generated')
  writeFileSync(join(cwd, 'app.ir.json'), read(join(input, 'schema.ir.json')))
  const settings = { schema: 'app.ir.json', codecs: false, rustCrate: 'workshop-models' }
  writeFileSync(config, 'export default ' + JSON.stringify(settings))
  cli(0, 'generate')
  const first = snapshot(dir)
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  assert.deepEqual(first, snapshot(dir))
  for (const file of readdirSync(input)) assert.equal(read(join(dir, file)), read(join(input, file)))
  writeFileSync(config, 'export default ' + JSON.stringify({ ...settings, kotlinPackage: 'demo.order.forms' }))
  assert.match(cli(1, 'generate', '--check'), /stale +generated\/Models.kt/)
  cli(0, 'generate')
  assert.match(read(join(dir, 'Models.kt')), /package demo.order.forms/)
  const second = snapshot(dir)
  for (const kotlinPackage of ['class.models', 'invalid-name', 'dev.example\nimport a', 'demo..app']) {
    writeFileSync(config, 'export default ' + JSON.stringify({ ...settings, kotlinPackage }))
    assert.match(cli(2, 'generate'), /kotlinPackage/)
    assert.deepEqual(snapshot(dir), second)
  }
})

test('a local consumer can run the guides from all three archives without ambient type packages', t => {
  const { cli, cwd, dir, schema, config } = project(t, true, true)
  const guide = (name: string) => examples(join(cwd, 'node_modules/@mofustack', name, 'README.md'), 'ts').join('\n')
  writeFileSync(schema, guide('schema') + `
    if (order.quantity !== 1 || restored.id !== order.id || restored.price !== '12.50') throw Error('Order')
    if (problem?.code !== 'format.emoji' || problem.path[0] !== 'icon') throw Error('Field validation')
  `)
  writeFileSync(join(cwd, 'form.ts'), guide('forms') + `
    if (typing.draft.seats !== '-' || issue?.code !== 'type.integer') throw Error('Draft')
    if (checked.seats !== 12 || patch.seats !== 32 || accepted.draft.seats !== '32') throw Error('Commit')
  `)
  writeFileSync(config, guide('cli'))
  mkdirSync(join(cwd, 'empty-types'))
  execFileSync(resolve('node_modules/.bin/tsc'), [
    '--ignoreConfig', '--target', 'ES2023', '--lib', 'ES2023', '--module', 'NodeNext', '--strict',
    '--typeRoots', './empty-types', '--exactOptionalPropertyTypes', '--noUncheckedIndexedAccess', '--noEmit',
    'mofu.schema.ts', 'mofu.config.ts', 'form.ts',
  ], { cwd, stdio: 'inherit' })
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  assert(existsSync(join(dir, 'Order.schema.json')))
  execFileSync('npm', ['ci', '--omit=dev', '--offline', '--ignore-scripts', '--no-fund', '--no-audit'], { cwd })
  assert.deepEqual(readdirSync(join(cwd, 'node_modules/@mofustack')).sort(), ['forms', 'schema'])
  for (const demo of ['mofu.schema.ts', 'form.ts']) execFileSync(process.execPath, [demo], { cwd })
})

test('Receipt declarations keep public names, reproduce exact IR and omit unused precise value implementations', t => {
  const { cli, cwd, config, dir, schema } = project(t, true, true)
  const input = resolve('examples/receipt/generated')
  writeFileSync(schema, read('examples/receipt/mofu.schema.ts'))
  writeFileSync(join(cwd, 'mofu.forms.ts'), read('examples/receipt/mofu.forms.ts'))
  writeFileSync(config, read('examples/receipt/mofu.config.ts'))
  writeFileSync(join(cwd, 'adapter.ts'), `
    import { codec, json, int64 } from '@mofustack/schema'
    import { Receipt } from './mofu.schema.js'
    import { ReceiptForm } from './mofu.forms.js'
    export const editor = (value: Receipt) => ReceiptForm.edit(value)
    export const transport = json(Receipt)
    export const sequence = codec(int64(), { decode: n => n.toString(), encode: BigInt })
  `)
  execFileSync(resolve('node_modules/.bin/tsc'), [
    '--ignoreConfig', '--target', 'ES2023', '--module', 'NodeNext', '--exactOptionalPropertyTypes',
    '--strict', '--declaration', '--outDir', 'dist', '--rewriteRelativeImportExtensions', 'mofu.schema.ts', 'mofu.forms.ts', 'adapter.ts',
  ], { cwd, stdio: 'inherit' })
  for (const name of ['adapter', 'mofu.schema', 'mofu.forms']) {
    const dts = read(join(cwd, 'dist', name + '.d.ts'))
    assert.doesNotMatch(dts, /node_modules|\/dist\/|\/Users\//)
    assert.match(dts, /@mofustack\/schema/)
  }
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { editor, transport, sequence } from './dist/adapter.js'
    const value = transport.decode(${JSON.stringify(JSON.parse(read('tests/values/vectors.json')).Receipt[0].input)})
    if (editor(value).set('price', '003.50').commit().saved?.price !== '3.50') throw Error('bad form')
    if (transport.parse(transport.stringify(value)).sequence !== 18446744073709551615n) throw Error('lost digits')
    if (sequence.encode('9007199254740993') !== 9007199254740993n) throw Error('bad codec')
  `], { cwd })
  cli(0, 'generate')
  const before = snapshot(dir)
  for (const file of readdirSync(input)) assert.equal(read(join(dir, file)), read(join(input, file)))
  writeFileSync(join(cwd, 'receipt.ir.json'), read(join(input, 'schema.ir.json')))
  writeFileSync(config, "export default { schema: 'receipt.ir.json', rustCrate: 'receipt-models', ordering: true, kotlinPackage: 'dev.mofustack.receipts' }")
  writeFileSync(schema, "throw Error('must not be loaded')")
  cli(0, 'generate')
  cli(0, 'generate', '--check')
  assert.deepEqual(snapshot(dir), before)
  for (const name of ['Models.swift', 'Models.kt', 'models.rs']) {
    const profile = read('examples/profile/generated/' + name)
    assert.doesNotMatch(profile, /MofuInstant|MofuBigInteger|MofuDecimal|mofu_base64|MofuBytes|MofuAsText|bytes\.base64|OrderBy|fn by_name/)
  }
})

test('the exact feature selection works for nested values with optional codecs', t => {
  const { cli, schema, config, dir } = project(t)
  for (const codecs of [true, false]) {
    writeFileSync(config, 'export default ' + JSON.stringify({ codecs }))
    for (const [expr, needle] of [
      ['instant()', 'MofuInstant'], ['decimal(6, 3)', 'MofuDecimal'], ['bytes()', 'bytes.maxLength'],
      ['bigInteger()', 'wide.minimum'], ['int64()', 'int64.range'],
    ] as const) {
      writeFileSync(schema, `
        import { array, object, instant, decimal, bytes, bigInteger, int64 } from '@mofustack/schema'
        export const Sample = object({ entries: array(object({ value: ${expr}.nullable().optional() })) })
      `)
      cli(0, 'generate')
      const files = ['Models.swift', 'Models.kt', 'models.rs'].map(n => read(join(dir, n)))
      for (const source of files) {
        assert(source.includes(needle), expr)
        if (!expr.includes('instant')) assert(!source.includes('MofuInstant'))
        if (!expr.includes('decimal')) assert(!source.includes('MofuDecimal'))
        if (!codecs) assert.doesNotMatch(source, /serde_json|kotlinx|JSONDecoder/)
      }
    }
  }
})
