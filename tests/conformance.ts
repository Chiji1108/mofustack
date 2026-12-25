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

run(process.execPath, ['scripts/fixtures.mjs'])
for (const args of [[], ['--check']]) run(process.execPath, [cli, 'generate', '--config', guide + '/mofu.config.ts', ...args])
for (const source of [standalone, plain]) {
  assert.doesNotMatch(readFileSync(`${source}/models.rs`, 'utf8'), /json/)
  assert.match(readFileSync(`${source}/Cargo.toml`, 'utf8'), /default-features = false/)
  assert.doesNotMatch(readFileSync(`${source}/Models.kt`, 'utf8'), /kotlinx|JsonElement|KSerializer/)
  assert.doesNotMatch(readFileSync(`${source}/Models.swift`, 'utf8'), /Codable|MofuReader/)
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

function swift() {
  const swiftDir = '.build/swift'
  run(process.execPath, ['scripts/swift.mjs'])
  const swiftc = ['-swift-version', '6', '-warnings-as-errors', '-I', swiftDir]
  const link = ['-L', swiftDir, '-lMofuSchema']
  run('swiftc', [...swiftc, `${example}/generated/Models.swift`, `${example}/native/main.swift`, ...link, '-o', swiftDir + '/profile'])
  checkExample('Swift', run(swiftDir + '/profile', []))
  rejectWrongId('swiftc', [...swiftc, '-typecheck', standalone + '/Models.swift', 'tests/compile-fail/brands.swift'])
  run('swiftc', [...swiftc, `${generated}/Models.swift`, 'tests/native/swift/main.swift', ...link, '-o', swiftDir + '/conformance'])
  checkNative('Swift', swiftDir + '/conformance')
  run('swiftc', [...swiftc, plain + '/Models.swift', 'examples/receipt/native/main.swift', ...link, '-o', swiftDir + '/receipt'])
  assert.equal(run(swiftDir + '/receipt', []), valueLine)
  for (const source of [standalone, generated]) {
    run('swiftc', [...swiftc, source + '/Models.swift', 'tests/direct/main.swift', ...link, '-o', swiftDir + '/direct'])
    console.log(run(swiftDir + '/direct', []), '(' + source + ')')
  }
  // New Xcode projects isolate code to the main actor. Models have to stay usable from every actor.
  const features = (...names: string[]) => names.flatMap(name => ['-enable-upcoming-feature', name])
  for (const flags of [['5', '-default-isolation', 'MainActor', ...features('NonisolatedNonsendingByDefault', 'InferIsolatedConformances')],
    ['6', '-default-isolation', 'MainActor', ...features('InternalImportsByDefault', 'MemberImportVisibility')]]) {
    for (const source of [standalone, generated, plain]) {
      run('swiftc', ['-typecheck', '-warnings-as-errors', '-I', swiftDir, '-swift-version', ...flags,
        source + '/Models.swift', ...(source === plain ? [] : ['tests/isolation/main.swift'])])
    }
  }
  run('swiftc', [...swiftc, '-parse-as-library', '-static', '-emit-library', '-emit-module', '-module-name', 'ProfileModels',
    '-emit-module-path', swiftDir + '/ProfileModels.swiftmodule', '-o', swiftDir + '/libProfileModels.a', example + '/generated/Models.swift'])
  run('swiftc', [...swiftc, standalone + '/Models.swift', 'tests/two-outputs/main.swift', '-lProfileModels', ...link,
    '-o', swiftDir + '/two-outputs'])
  console.log(run(swiftDir + '/two-outputs', []))
  assert.equal(run('swift', ['run', '--quiet', '--package-path', guide, '--scratch-path', '.build/swift-guide']), '32')

  console.log('Swift passed the quick start and the direct edits, and rejected a MemberId where a WorkshopId was required.')
}

function rust() {
  const rustDir = 'tests/native/rust'
  // Build the packages one at a time. Together they would turn on the json feature for the models without codecs.
  const cargo = (command: string, manifest: string, target: string, ...args: string[]) =>
    [command, '--quiet', '--offline', '--manifest-path', manifest, '--target-dir', resolve('.build/' + target), ...args]
  run('cargo', cargo('build', rustDir + '/Cargo.toml', 'cargo', '--locked', '-p', 'conformance'))
  checkExample('Rust', run('.build/cargo/debug/profile', []))
  run('.build/cargo/debug/enum_only', [])
  checkNative('Rust', '.build/cargo/debug/conformance')
  run('cargo', cargo('build', rustDir + '/Cargo.toml', 'cargo-direct', '--locked', '-p', 'direct'))
  assert.doesNotMatch(run('cargo', ['tree', '--offline', '--locked', '--manifest-path', rustDir + '/Cargo.toml', '-p', 'direct']), /serde/)
  console.log(run('.build/cargo-direct/debug/direct', []))
  console.log(run('.build/cargo-direct/debug/two-outputs', []))
  assert.equal(run('.build/cargo-direct/debug/receipt', []), valueLine)
  rejectWrongId('cargo', cargo('build', rustDir + '/Cargo.toml', 'cargo-direct', '--locked', '-p', 'direct', '--example', 'brands'))
  assert.equal(run('cargo', cargo('run', guide + '/Cargo.toml', 'cargo')), '32')
  const app = '.build/cargo-direct/debug/workshop-editor'
  run('cargo', cargo('build', 'examples/workshop/rust/Cargo.toml', 'cargo-direct', '--locked'))
  const edit = spawnSync(app, ['--ja', '-', '0032'], { encoding: 'utf8' })
  assert.equal(edit.status, 0)
  assert.match(edit.stderr, /type.integer.*整数/)
  assert.match(edit.stdout.trim(), / · 32$/)
  assert.equal(spawnSync(app, ['0']).status, 1)

  console.log('Rust passed the quick start and the direct edits, and rejected a MemberId where a WorkshopId was required.')
}

function kotlin() {
  const kotlinDir = 'tests/native/kotlin'
  const gradle = ['-q', '--console=plain', '-p', kotlinDir]
  checkExample('Kotlin', run('gradle', [...gradle, '-Pmode=profile', 'run']))
  assert.equal(run('gradle', ['-q', '--console=plain', '-p', guide, 'run']), '32')
  run('gradle', [...gradle, 'installDist'])
  checkNative('Kotlin', '.build/kotlin/conformance/install/mofu-schema-conformance/bin/mofu-schema-conformance')
  for (const mode of ['direct', 'workshop', 'twoOutputs']) {
    console.log(run('gradle', [...gradle, '-Pmode=' + mode, 'run']), '(' + mode + ')')
  }
  rejectWrongId('gradle', [...gradle, '-Pmode=brands', 'compileKotlin'])
  assert.equal(run('gradle', [...gradle, '-Pmode=values', 'run']), valueLine)
  console.log('Kotlin passed the quick start and the direct edits, and rejected a MemberId where a WorkshopId was required.')
}

// Name languages to check only those, such as `node .build/typescript/tests/conformance.js swift`.
const languages = { swift, rust, kotlin }
const chosen = process.argv.slice(2)
for (const [name, check] of Object.entries(languages)) if (!chosen.length || chosen.includes(name)) check()
