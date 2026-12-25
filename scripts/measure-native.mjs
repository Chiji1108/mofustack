import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { generateFixtures } from './fixtures.mjs'
import { buildSwiftPackage } from './swift.mjs'

const out = '.build/bench'
const src = 'examples/workshop/generated/'
const gradle = 'tests/native/kotlin'
mkdirSync(out, { recursive: true })
generateFixtures()

const bytes = path => statSync(path).size
function command([bin, ...args]) {
  return execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 300_000 }).trim()
}
function measure(language, file, build, artifact, run = [artifact]) {
  const start = performance.now()
  command(build)
  const buildMs = Math.round(performance.now() - start)
  const results = command(run).split(/\s+/).map(Number)
  assert.equal(results.length, 3)
  assert(results.every(n => Number.isSafeInteger(n) && n > 0))
  const [fieldNs, eventNs, formNs] = results
  return { language, sourceBytes: bytes(src + file), buildMs, artifactBytes: bytes(artifact), fieldNs, eventNs, formNs }
}

console.log(process.platform, process.arch, command(['swiftc', '--version']).split('\n')[0],
  command(['rustc', '--version']), command(['gradle', '--version']).match(/Gradle [\d.]+/)?.[0])
console.log('One build of the models and the benchmark, then median ns/call for 7 batches of 20,000 alternating valid/invalid inputs after 4 warm-ups.')
console.log('Artifacts include the benchmark and, except for Kotlin, the shared library. Stripped executables, JVM application jar only.')
const install = resolve('.build/kotlin/measure/install/mofu-schema-conformance')
const cargo = ['--quiet', '--offline', '--locked', '--manifest-path', 'tests/native/rust/Cargo.toml', '--target-dir', '.build/cargo-direct', '--profile', 'measure']
const buildRust = ['cargo', 'build', ...cargo, '-p', 'direct', '--bin', 'measure']
const buildKotlin = ['gradle', '-q', '--console=plain', '-p', gradle, '-Pmode=measure', 'clean', 'installDist']
// Apps build the shared libraries once. Leave them out of the build times.
const library = buildSwiftPackage(out + '/package', ['-Osize'])
command(buildRust)
command(['cargo', 'clean', ...cargo, '-p', 'direct', '-p', 'workshop-models'])
command(buildKotlin)
console.table([
  measure('Swift', 'Models.swift', ['swiftc', '-swift-version', '6', '-warnings-as-errors', '-Osize',
    '-whole-module-optimization', src + 'Models.swift', 'tests/bench/main.swift', ...library,
    '-Xlinker', '-dead_strip', '-Xlinker', '-S', '-Xlinker', '-x', '-o', out + '/swift'], out + '/swift'),
  measure('Rust', 'models.rs', buildRust, '.build/cargo-direct/measure/measure'),
  measure('Kotlin/JVM', 'Models.kt', buildKotlin, install + '/lib/mofu-schema-conformance.jar', [install + '/bin/mofu-schema-conformance']),
])
console.log('Shared Kotlin library', bytes(install + '/lib/mofu-schema-0.0.0.jar'), 'bytes')
