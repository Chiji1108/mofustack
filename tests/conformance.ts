import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { binary64Matrix } from './values/binary64.ts'
import { conversionMatrix } from './values/conversions.ts'
import { nativeExamples } from './guide.ts'
import { formatMatrix, profileMatrix, suites, valueMatrix, verifyTypeScript } from './vectors.ts'

function run(executable: string, args: string[], input = '') {
  return execFileSync(executable, args, {
    encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'], timeout: 300_000, maxBuffer: 16 * 1024 * 1024,
  }).trim()
}

const direct = '.build/direct'
const guide = direct + '/guide'
nativeExamples(guide)
const standalone = 'examples/workshop/generated'
mkdirSync(direct, { recursive: true })
const total = suites.reduce((n, suite) => n + suite.cases.length, 0)
const matrix = profileMatrix()
const formats = formatMatrix()
const values = valueMatrix()
const conversions = conversionMatrix()
const floats = binary64Matrix()
const generated = '.build/conformance/generated'
const example = 'examples/profile'
const plain = '.build/conformance/plain'
const valuesDir = direct + '/values'
mkdirSync(valuesDir, { recursive: true })
const valueLine = 'Receipt 125.50 at 2028-02-29T23:00:00.123456789Z'
const cli = 'packages/cli/bin/mofu.mjs'

// Require a real type mismatch. A missing compiler, import error or broken build cannot count as a pass.
function rejectWrongId(executable: string, args: string[]) {
  const test = spawnSync(executable, args, { encoding: 'utf8', timeout: 300_000 })
  assert.ifError(test.error)
  const diagnostics = test.stdout + test.stderr
  assert.notEqual(test.status, 0, executable + ' accepted MemberId as WorkshopId')
  assert.match(diagnostics, /['`]MemberId['`]/)
  assert.match(diagnostics, /['`]WorkshopId['`]/)
  assert.match(diagnostics, /cannot convert|type mismatch|mismatched types/i)
}

function checkExample(label: string, output: string) {
  const first = output.split('\n')[0]
  assert(first)
  assert.deepEqual(JSON.parse(first), { name: 'Mofu 🐾', bio: null }, label)
}

function checkNative(label: string, executable: string) {
  for (const { model, cases } of [...suites, { model: 'Profile', cases: matrix }, { model: 'Formats', cases: formats },
    { model: 'ExactValues', cases: values }, { model: 'Conversions', cases: conversions },
    { model: 'ReceiptPatch', cases: floats }]) {
    const batch = cases.map(c => c.wire).join('\n') + '\n'
    const lines = run(executable, [model], batch).split('\n')
    assert.equal(lines.length, cases.length, label + ' / ' + model)
    for (const [i, { id, expected }] of cases.entries()) {
      const line = lines[i]
      assert(line)
      assert.deepEqual(JSON.parse(line), expected, `${label} / ${model} / ${id}`)
    }
  }
  console.log(`${label} passed the standalone example, ${total} shared cases, ${matrix.length} Profile combinations and ${formats.length} format mutations, ${values.length} exact-value checks, ${conversions.length} explicit conversions and ${floats.length} binary64 samples.`)
}

for (const args of [[], ['--check']]) {
  for (const config of [guide + '/mofu.config.ts', 'tests/fixtures/mofu.config.ts', 'tests/fixtures/enum/mofu.config.ts', 'tests/fixtures/plain/mofu.config.ts']) {
    run(process.execPath, [cli, 'generate', '--config', config, ...args])
  }
}
for (const source of [standalone, plain]) {
  assert.doesNotMatch(readFileSync(`${source}/models.rs`, 'utf8'), /serde|serde_json/)
  assert.doesNotMatch(readFileSync(`${source}/Models.kt`, 'utf8'), /kotlinx|JsonElement|KSerializer/)
  assert.doesNotMatch(readFileSync(`${source}/Models.swift`, 'utf8'), /MofuJSON|Codable|JSONDecoder/)
}
assert.equal(readFileSync(`${generated}/Profile.schema.json`, 'utf8'),
  readFileSync(`${example}/generated/Profile.schema.json`, 'utf8'))

checkExample('TypeScript', run(process.execPath, ['.build/typescript/examples/profile/main.js']))
const receipt = run(process.execPath, ['.build/typescript/examples/receipt/main.js'])
assert.match(receipt, /Same receipt true/)
assert.match(receipt, /Changed fields \[ 'memo' \]/)
const workshop = run(process.execPath, ['.build/typescript/examples/workshop/main.js'])
assert.match(workshop, /type.integer/)
assert.match(workshop, /Saved "0032" as 32 seats\. Original capacity is still 12/)
assert.match(workshop, /Update rejected\. \$\.endsOn \[compare\.gte\]/)
assert.match(workshop, /Woodblock Printing \{ capacity: 16, price: 0, notes: null \}/)
verifyTypeScript(generated)
console.log(`TypeScript and Standard Schema passed ${total} shared cases. JSON Schema structure checked.`)

const swift = ['-swift-version', '6', '-warnings-as-errors']
run('swiftc', [...swift, `${example}/generated/Models.swift`, `${example}/native/main.swift`, '-o', '.build/profile'])
checkExample('Swift', run('.build/profile', []))
rejectWrongId('swiftc', [...swift, '-typecheck', standalone + '/Models.swift', 'tests/compile-fail/brands.swift'])
run('swiftc', [...swift, guide + '/generated/Models.swift', guide + '/main.swift', '-o', guide + '/swift'])
assert.equal(run(guide + '/swift', []), '32')
run('swiftc', [...swift, `${generated}/Models.swift`, 'tests/native/swift/main.swift', '-o', '.build/conformance/swift'])
checkNative('Swift', '.build/conformance/swift')
run('swiftc', [...swift, plain + '/Models.swift', 'examples/receipt/native/main.swift', '-o', valuesDir + '/swift'])
assert.equal(run(valuesDir + '/swift', []), valueLine)
for (const source of [standalone, generated]) {
  run('swiftc', [...swift, source + '/Models.swift', 'tests/direct/main.swift', '-o', direct + '/swift'])
  console.log(run(direct + '/swift', []), '(' + source + ')')
}

const rustDir = 'tests/native/rust'
const cargo = ['--quiet', '--manifest-path', `${rustDir}/Cargo.toml`, '--locked', '--target-dir', resolve('.build/cargo')]
run('cargo', ['build', ...cargo])
checkExample('Rust', run('.build/cargo/debug/profile', []))
run('.build/cargo/debug/enum_only', [])
checkNative('Rust', '.build/cargo/debug/mofu-schema-conformance')
const rust = ['--edition', '2024', '-D', 'warnings']
run('rustc', [...rust, '--crate-name', 'models', '--crate-type', 'lib', standalone + '/models.rs', '--out-dir', direct])
run('rustc', [...rust, '--extern', 'models=' + direct + '/libmodels.rlib', 'tests/direct/main.rs', '-o', direct + '/rust'])
console.log(run(direct + '/rust', []))
rejectWrongId('rustc', [...rust, '--crate-type', 'lib', '--extern', 'models=' + direct + '/libmodels.rlib',
  'tests/compile-fail/brands.rs', '--out-dir', direct])
assert.equal(run('cargo', ['run', '--quiet', '--offline', '--manifest-path', guide + '/Cargo.toml',
  '--target-dir', resolve('.build/cargo')]), '32')
run('rustc', [...rust, '--crate-name', 'models', '--crate-type', 'lib', plain + '/models.rs', '--out-dir', valuesDir])
run('rustc', [...rust, '--extern', 'models=' + valuesDir + '/libmodels.rlib', 'examples/receipt/native/main.rs', '-o', valuesDir + '/rust'])
assert.equal(run(valuesDir + '/rust', []), valueLine)
const app = direct + '/workshop'
run('rustc', [...rust, 'examples/workshop/rust/main.rs', '-o', app])
const edit = spawnSync(app, ['--ja', '-', '0032'], { encoding: 'utf8' })
assert.equal(edit.status, 0)
assert.match(edit.stderr, /type.integer.*整数/)
assert.match(edit.stdout.trim(), / · 32$/)
assert.equal(spawnSync(app, ['0']).status, 1)

const kotlinDir = 'tests/native/kotlin'
const gradle = ['-q', '--console=plain', '-p', kotlinDir]
checkExample('Kotlin', run('gradle', [...gradle, '-Pmode=profile', 'run']))
assert.equal(run('gradle', [...gradle, '-Pmode=guide', 'run']), '32')
console.log('All four quick-start edits rejected "-" and saved "0032" as 32.')
run('gradle', [...gradle, 'installDist'])
checkNative('Kotlin', '.build/kotlin/conformance/install/mofu-schema-conformance/bin/mofu-schema-conformance')
for (const mode of ['direct', 'workshop']) {
  console.log(run('gradle', [...gradle, '-Pmode=' + mode, 'run']), '(' + mode + ')')
}
rejectWrongId('gradle', [...gradle, '-Pmode=brands', 'compileKotlin'])
assert.equal(run('gradle', [...gradle, '-Pmode=values', 'run']), valueLine)
console.log('All three native Receipt examples passed direct edits and semantic comparisons without JSON dependencies.')
console.log('Swift, Kotlin and Rust rejected a MemberId where a WorkshopId was required.')
