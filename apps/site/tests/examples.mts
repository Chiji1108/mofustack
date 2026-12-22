import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { recipes } from '../src/recipes.ts'
import { samples, keys } from '../src/play/catalog.ts'
import { infer } from '../src/play/inference.ts'
import { declarations } from '../src/play/declarations.ts'
import { run, type RequestData } from '../src/play/engine.ts'
import type { DocData } from '../src/guide.ts'

const native = process.argv.includes('--native')
const path = resolve(native ? '.build/native' : '.build/examples')
const read = (f: string) => readFileSync(f, 'utf8')
const save = (f: string, s: string) => writeFileSync(join(path, f), s.endsWith('\n') ? s : s + '\n')
const blocks = (lang: string, name: string) => {
  const article: DocData = JSON.parse(read('src/generated/docs/' + lang + '-' + name + '.json'))
  return article.blocks.flatMap((b) => ('panes' in b ? b.panes.map(({ lang, code }) => ({ lang, code })) : []))
}
const sample = (name: string, lang: string) => blocks('en', name).find((block) => block.lang === lang)!.code
function runTask(binary: string, ...args: string[]) {
  return execFileSync(binary, args, {
    cwd: path,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, NO_COLOR: '1' },
  }).trim()
}

rmSync(path, { recursive: true, force: true })
mkdirSync(path, { recursive: true })
save('package.json', '{"type":"module","private":true}')
const snippets: Record<string, string> = {}
let count = 0
for (const file of readdirSync('content/en').filter((f) => f.endsWith('.md'))) {
  const id = file.slice(0, -3)
  const code = blocks('en', id)
  assert.deepEqual(blocks('ja', id), code, 'Use the same examples for both languages in ' + file)
  count += code.length
  const ts = code.filter((b) => b.lang === 'ts').map((b) => b.code)
  if (id === 'generate') {
    snippets['mofu.schema'] = ts[0]!
    snippets['mofu.config'] = ts[1]!
    assert(ts[0]?.includes(samples.event.source), 'Keep Event consistent with Playground')
  } else if (id === 'start') {
    snippets[id] = declarations(ts[0]!).prefix + ts[0]
  } else if (ts.length) snippets[id] = ts.join('\n\n')
}
for (const id of ['index', 'start', 'schema', 'models', 'forms', 'generate']) {
  const declaration = sample(id, 'ts')
  const { moduleText } = declarations(declaration)
  assert.equal(declarations(moduleText).moduleText, moduleText)
  const result = run(
    { source: declaration, model: '', view: 'ir', codecs: false, order: false, input: '{}', lang: 'en' },
    () => {
      throw new Error('Unexpected template')
    },
  )
  assert(result.type === 'file', 'Check Playground support for ' + id)
  snippets['download-' + id] = moduleText
}
for (const [id, recipe] of Object.entries(recipes)) snippets['recipe-' + id] = recipe
for (const key of keys) {
  const { moduleText } = declarations(samples[key].source)
  snippets['example-' + key] = moduleText
  const source = run(
    {
      source: samples[key].source,
      input: '{}',
      lang: 'en',
      model: '',
      view: 'types',
      codecs: false,
      order: false,
    },
    () => {
      throw new Error('Unexpected template')
    },
  )
  assert(source.type === 'types')
  const result = infer(source)
  assert(result.type === 'file')
  snippets['inferred-' + key] = result.text
}
for (const [id, source] of Object.entries(snippets)) save(id + '.ts', source)
const tsc = resolve('node_modules/.bin/tsc')
const testFiles = Object.keys(snippets).map((id) => id + '.ts')
try {
  const out = runTask(
    tsc,
    '--ignoreConfig',
    '--module',
    'NodeNext',
    '--target',
    'ES2023',
    '--strict',
    '--exactOptionalPropertyTypes',
    '--skipLibCheck',
    '--noEmit',
    ...testFiles,
  )
  if (out) console.log(out)
} catch (e) {
  if (e && typeof e === 'object' && 'stdout' in e) console.error(e.stdout)
  throw e
}
const normalize = (line: string) =>
  line.replace(/^\[[^\]]*\]/, (block) => block.replaceAll("'", '"').replace(/\s/g, ''))
let checked = 0
for (const [id, source] of Object.entries(snippets)) {
  const output = runTask(process.execPath, id + '.ts')
  const expected = [...source.matchAll(/console\.log\(.*\)\s*\/\/ (.+)$/gm)].map((m) => normalize(m[1]!))
  const lines = output ? output.split('\n').map(normalize) : []
  assert.deepEqual(lines.slice(0, expected.length), expected, id + ' disagrees with a comment')
  assert.equal(lines.length, (source.match(/console\.log\(/g) ?? []).length, id + ' has a missing log')
  checked += expected.length
}
console.log(
  count +
    ' matching code blocks per locale. Typechecked and ran ' +
    testFiles.length +
    ' TS files. Checked ' +
    checked +
    ' logged expectations.',
)

const bin = resolve('../../packages/cli/bin/mofu.mjs')
runTask(process.execPath, bin, 'generate')
runTask(process.execPath, bin, 'generate', '--check')
const files: Record<string, string> = JSON.parse(read('src/generated/templates.json'))
const template = (file: string) => files[file]!
const args: RequestData = {
  source: samples.event.source,
  lang: 'en',
  view: 'swift',
  input: '{}',
  model: '',
  order: false,
  codecs: false,
}
for (const view of ['swift', 'kotlin', 'rust', 'cargo', 'ir', 'json'] as const) {
  const result = run({ ...args, view }, template)
  assert(result.type === 'file', view + ' export failed')
  assert.equal(result.text, read(join(path, 'generated', result.filename)), view + ' differs from CLI')
}
// Install the editor download as the actual CLI declaration. The files must still be current.
save('mofu.schema.ts', snippets['download-generate']!)
runTask(process.execPath, bin, 'generate', '--check')
console.log('CLI files are current. All six browser outputs match byte for byte.')

if (native) {
  for (const target of ['swift', 'kotlin', 'rust']) {
    assert.equal(sample('generate', target), sample(target, target))
  }
  save('main.swift', sample('swift', 'swift'))
  runTask(
    'swiftc',
    '-swift-version',
    '6',
    '-warnings-as-errors',
    'generated/Models.swift',
    'main.swift',
    '-o',
    'event',
  )
  assert.equal(runTask(join(path, 'event')), '32')
  console.log('Swift example passed.')
  mkdirSync(join(path, 'src'))
  save('src/main.rs', sample('rust', 'rust'))
  save(
    'Cargo.toml',
    '[package]\nname = "mofu-guide"\nversion = "0.0.0"\nedition = "2024"\n' + sample('rust', 'toml'),
  )
  assert.equal(runTask('cargo', 'run', '--quiet', '--offline'), '32')
  console.log('Rust example passed.')
  save('Main.kt', sample('kotlin', 'kotlin'))
  save('settings.gradle.kts', 'rootProject.name = "mofu-guide"')
  save(
    'build.gradle.kts',
    `plugins {
    kotlin("jvm") version "2.4.21"
    application
}
repositories { mavenCentral() }
kotlin { compilerOptions.allWarningsAsErrors.set(true) }
application { mainClass.set("MainKt") }`,
  )
  mkdirSync(join(path, 'src/main/kotlin'), { recursive: true })
  for (const source of ['generated/Models.kt', 'Main.kt'])
    save('src/main/kotlin/' + source.split('/').pop(), read(join(path, source)))
  assert.equal(runTask('gradle', '--console=plain', '-q', 'run').split('\n').at(-1), '32')
  console.log('Kotlin example passed.')

  // The public invoice fixture exposed a restriction on uppercase wire codes.
  // Exercise all three native JSON implementations, including a defaulted code.
  const source = samples.invoice.source.replace("'JPY')", "'JPY').default('USD')")
  const generate = (view: RequestData['view']) =>
    run({ ...args, source, view, codecs: true, order: true }, template)
  for (const view of ['swift', 'kotlin', 'rust', 'cargo'] as const) {
    const file = generate(view)
    assert(file.type === 'file')
    save('generated/' + file.filename, file.text.trimEnd())
  }
  const row = samples.invoice.value
  const missing = { ...row, currency: undefined }
  const inputs = [missing, row, { ...row, currency: 'EUR' }, { ...row, currency: 'JPY' }].map((v) =>
    JSON.stringify(v),
  )
  const expected = inputs.map((input) => {
    const answer = run({ ...args, source, view: 'validate', input }, template)
    assert(answer.type === 'result' && !answer.issues.length)
    return JSON.parse(answer.wire)
  })
  const compare = (s: string) =>
    assert.deepEqual(
      s
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line)),
      expected,
    )
  save(
    'main.swift',
    `import Foundation
for line in [${inputs.map((s) => '#"' + s + '"#').join(', ')}] {
    let row = try MofuJSON.decode(Invoice.self, from: Data(line.utf8))
    print(String(decoding: try JSONEncoder().encode(row), as: UTF8.self))
}`,
  )
  runTask(
    'swiftc',
    '-swift-version',
    '6',
    '-warnings-as-errors',
    'generated/Models.swift',
    'main.swift',
    '-o',
    'invoice',
  )
  compare(runTask(join(path, 'invoice')))
  save('Cargo.toml', read(join(path, 'Cargo.toml')) + 'serde_json = "1"')
  save(
    'src/main.rs',
    `use mofu_models::Invoice;
fn main() {
    for s in [${inputs.map((s) => 'r#"' + s + '"#').join(', ')}] {
        let row: Invoice = serde_json::from_str(s).unwrap();
        println!("{}", serde_json::to_string(&row).unwrap());
    }
}`,
  )
  compare(runTask('cargo', 'run', '--quiet', '--offline'))
  save('src/main/kotlin/Models.kt', read(join(path, 'generated/Models.kt')))
  save(
    'src/main/kotlin/Main.kt',
    `import dev.mofustack.generated.*
import kotlinx.serialization.json.Json

fun main() {
    for (line in listOf(${inputs.map((s) => '"""' + s + '"""').join(', ')})) {
        val row = Json.decodeFromString(Invoice, line)
        println(Json.encodeToString(Invoice, row))
    }
}`,
  )
  save(
    'build.gradle.kts',
    read(join(path, 'build.gradle.kts')) +
      'dependencies { implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0") }',
  )
  compare(runTask('gradle', '--console=plain', '-q', 'run'))
  console.log(
    'Confirmed USD, EUR, JPY and default USD after native round trips with uint64, decimal and nanoseconds.',
  )
}
