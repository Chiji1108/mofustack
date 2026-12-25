// Build the same headless editor for each platform.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { generateFixtures } from './fixtures.mjs'
import { buildSwiftPackage } from './swift.mjs'

const run = (file, ...args) => execFileSync(file, args, {
  stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', timeout: 300_000,
}).trimEnd()
const input = process.argv.slice(2)
const sample = ['🐾🐾', '🇯🇵', '👨‍👩‍👧‍👦', '❤', '❤️', '1️⃣', '👍🏻', '🏻']
const args = input.length ? input : sample
const root = 'examples/reactions'
const out = '.build/conformance/reactions'
const bin = '.build/direct/reactions'
mkdirSync(bin, { recursive: true })
generateFixtures()
for (const file of ['Models.swift', 'Models.kt', 'models.rs']) {
  const body = readFileSync(out + '/' + file, 'utf8')
  assert.doesNotMatch(body, /json|kotlinx|Codable|MofuCodec|MofuControl|Unicode Emoji/, file)
}

const expected = run(process.execPath, root + '/edit.ts', ...args)
if (!input.length) {
  assert.equal(expected, ['format.emoji', '🇯🇵', '👨‍👩‍👧‍👦', 'format.emoji', '❤️', '1️⃣', '👍🏻',
    'format.emoji', 'print-club ❤ 👍🏻'].join('\n'))
}
function check(language, file) {
  assert.equal(run(file, ...args), expected, language)
}
run('swiftc', '-swift-version', '6', '-warnings-as-errors', out + '/Models.swift', root + '/native/main.swift',
  ...buildSwiftPackage(), '-o', bin + '/swift')
check('Swift', bin + '/swift')
run('cargo', 'build', '--quiet', '--offline', '--locked', '--manifest-path', 'tests/native/rust/Cargo.toml',
  '--target-dir', '.build/cargo-direct', '-p', 'direct', '--bin', 'reactions')
check('Rust', '.build/cargo-direct/debug/reactions')
run('gradle', '-q', '--console=plain', '-p', 'tests/native/kotlin', '-Pmode=reactions', 'installDist')
check('Kotlin', '.build/kotlin/reactions/install/mofu-schema-conformance/bin/mofu-schema-conformance')

const lines = expected.split('\n')
for (const [i, icon] of args.entries()) console.log(JSON.stringify(icon), '→', lines[i])
console.log('Topic · imported avatar · last accepted reaction', lines.at(-1))
console.log('TypeScript, Swift, Kotlin and Rust produced identical edits.')
