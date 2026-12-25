// Compare the same one-field model and command-line check. Only its declaration changes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { buildSync, version } from 'esbuild'
import { emoji, object, text } from '@mofustack/schema'
import { emojiData, emojiVersion, toIR } from '@mofustack/schema/ir'
import { emit } from '../packages/cli/dist/emit/index.js'
import { buildSwiftPackage } from './swift.mjs'

const root = '.build/payloads'
mkdirSync(root, { recursive: true })
const bytes = source => Buffer.byteLength(source)
const gzip = source => gzipSync(source, { level: 9 }).length
const size = file => statSync(file).size
const command = (...args) => execFileSync(args[0], args.slice(1), {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 300_000,
}).trim()

console.log(process.platform, process.arch, process.version, 'esbuild', version,
  'Unicode Emoji', emojiVersion, Buffer.from(emojiData, 'base64').length, 'table bytes')

const bundles = {
  text: 'object({ icon: text() })',
  emoji: 'object({ icon: emoji() })',
  both: 'object({ icon: emoji(), alt: emoji({ allowUnqualified: true }) })',
  literals: 'object({ icon: text().trimmed().startsWith("@").includes("👋") })',
  form: 'form(object({ icon: text() }))',
  values: 'object({ price: decimal(24, 2).min("0"), amount: uint64(), at: instant(), image: bytes() })',
}
const browser = []
for (const [feature, body] of Object.entries(bundles)) {
  const result = buildSync({
    stdin: {
      contents: `import { object, text, emoji, decimal, instant, bytes, uint64 } from '@mofustack/schema'
        import { form } from '@mofustack/forms'
        export const Avatar = ${body}
        export const check = value => Avatar['~standard'].validate(value)`,
      resolveDir: process.cwd(),
    },
    bundle: true, minify: true, metafile: true, write: false, format: 'esm', platform: 'browser', target: 'es2023',
  })
  const source = result.outputFiles[0].text
  const inputs = Object.entries(Object.values(result.metafile.outputs)[0].inputs)
  const used = pattern => inputs.reduce((sum, [file, v]) => sum + (pattern.test(file) ? v.bytesInOutput : 0), 0)
  const emojiBytes = used(/\/emoji-data\.js$/)
  const formsBytes = used(/\/forms\//)
  const hasEmoji = feature === 'emoji' || feature === 'both'
  assert.equal(emojiBytes > 0, hasEmoji)
  assert.equal(source.split(emojiData.slice(0, 70)).length, hasEmoji ? 2 : 1)
  assert.equal(formsBytes > 0, feature === 'form')
  writeFileSync(`${root}/${feature}.mjs`, source)
  const { check } = await import(`../${root}/${feature}.mjs`)
  if (feature === 'text' || feature === 'emoji') {
    assert(!check({ icon: '👨‍👩‍👧‍👦' }).issues)
    assert.equal(!!check({ icon: '🐾🐾' }).issues, hasEmoji)
  }
  browser.push({ feature, minified: bytes(source), gzip: gzip(source), emojiBytes, formsBytes })
}
console.table(browser)

const native = []
const library = buildSwiftPackage(root + '/package', ['-Osize'])
const strip = ['-Xlinker', '-dead_strip', '-Xlinker', '-S', '-Xlinker', '-x']
for (const [mode, rule] of [['sizeText', text()], ['sizeEmoji', emoji()]]) {
  const folder = root + '/' + mode
  mkdirSync(folder + '/app', { recursive: true })
  const files = emit(toIR({ Avatar: object({ icon: rule }) }), ['swift', 'kotlin', 'rust'],
    { codecs: false, ordering: false, kotlinPackage: 'dev.test.sizes', rustCrate: 'models' })
  for (const [name, source] of files) {
    assert(!source.includes(emojiData.slice(0, 70)))
    assert.doesNotMatch(source, /Unicode Emoji|serde|MofuEditor|MofuDraft|MofuControl/)
    writeFileSync(folder + '/' + name, source)
  }

  function measure(language, file, artifact, build, program = artifact) {
    command(...build)
    assert.equal(command(program, '👨‍👩‍👧‍👦'), 'true')
    assert.equal(command(program, '🐾🐾'), String(mode === 'sizeText'))
    const source = files.get(file)
    // Mach-O segments contain page padding. Section totals expose differences even when the file lengths match.
    const textSections = process.platform === 'darwin' && language !== 'Kotlin'
      ? Number(command('size', '-m', artifact).match(/Segment __TEXT:[\s\S]*?\btotal (\d+)/)?.[1]) : null
    if (textSections !== null) assert(Number.isSafeInteger(textSections))
    native.push({ language, mode, source: bytes(source), gzip: gzip(source), artifact: size(artifact), textSections })
  }

  writeFileSync(folder + '/main.swift', 'print(Avatar(icon: CommandLine.arguments[1]).validate().isEmpty)\n')
  measure('Swift', 'Models.swift', folder + '/swift', ['swiftc', '-swift-version', '6', '-warnings-as-errors',
    '-Osize', '-whole-module-optimization', folder + '/Models.swift', folder + '/main.swift', ...library, ...strip, '-o', folder + '/swift'])
  writeFileSync(folder + '/app/main.rs', `fn main() {
    let icon = std::env::args().nth(1).unwrap();
    println!("{}", models::Avatar { icon }.validate().is_ok());
}
`)
  writeFileSync(folder + '/app/Cargo.toml', `[package]
name = "${mode.toLowerCase()}"
version = "0.0.0"
edition = "2024"

[[bin]]
name = "${mode.toLowerCase()}"
path = "main.rs"

[dependencies]
models = { path = ".." }

[profile.release]
opt-level = "s"
strip = "symbols"
`)
  measure('Rust', 'models.rs', '.build/cargo-size/release/' + mode.toLowerCase(), ['cargo', 'build', '--quiet', '--offline',
    '--release', '--manifest-path', folder + '/app/Cargo.toml', '--target-dir', '.build/cargo-size'])
  writeFileSync(folder + '/Main.kt', `import dev.test.sizes.Avatar
fun main(args: Array<String>) = println(Avatar(args[0]).validate().isEmpty())
`)
  const install = '.build/kotlin/' + mode + '/install/mofu-schema-conformance'
  measure('Kotlin', 'Models.kt', install + '/lib/mofu-schema-conformance.jar',
    ['gradle', '-q', '--console=plain', '-p', 'tests/native/kotlin', '-Pmode=' + mode, 'installDist'],
    install + '/bin/mofu-schema-conformance')
}
console.table(native)
writeFileSync(root + '/result.json', JSON.stringify({ browser, native }, null, 2) + '\n')
