import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSwiftPackage } from '../../scripts/swift.mjs'

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const library = buildSwiftPackage(resolve('.build/swift'))
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const run = (file, ...args) => execFileSync(file, args, { stdio: 'inherit' })
const node = (...args) => run(process.execPath, ...args)
mkdirSync('build', { recursive: true })
node('emit.ts')
node('--test', 'plan.test.ts')
const manifest = ['--manifest-path', 'rust/Cargo.toml', '--locked', '--target-dir', 'build/cargo']
// build.rs runs the same vendored protoc for prost, Java and JS / TypeScript.
const bindings = ['build/es/receipt_pb.js', 'build/es/receipt_v2_pb.js',
  'build/java/dev/mofustack/interop/Transfer.java', 'build/java/dev/mofustack/interop/v2/Transfer.java']
if (!bindings.every(file => existsSync(file))) {
  run('cargo', 'clean', '-q', ...manifest, '-p', 'mofu-interop-experiment')
}
run('cargo', 'build', '-q', ...manifest, '--bin', 'mofu-interop-experiment')
run('../../node_modules/.bin/tsc', '-p', 'tsconfig.json')
run('swiftc', '-swift-version', '6', '-warnings-as-errors', '../../examples/receipt/generated/Models.swift',
  'swift/main.swift', ...library, '-o', 'build/swift')
run('gradle', '--console=plain', '-q', '-p', 'kotlin', 'installDist')
const work = mkdtempSync(resolve('build/trip-'))
let ok = false
try {
  node('seed.ts', work)
  run('cargo', 'run', '-q', ...manifest, '--no-default-features', '--bin', 'precision-probe', '--', work)
  run('build/swift', work, 'create')
  run('kotlin/build/install/mofu-interop-experiment/bin/mofu-interop-experiment', work)
  run('build/cargo/debug/mofu-interop-experiment', work)
  run('build/swift', work, 'reopen')
  node('verify.ts', work)
  ok = true
} finally {
  if (ok) rmSync(work, { recursive: true })
  else console.error('Reproducible test inputs and intermediate files retained in', work)
}
