// Build the Swift package once, so that each test program links it in a single swiftc call.
import { execFileSync } from 'node:child_process'
import { globSync, mkdirSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath } from 'node:url'

/** Returns the arguments that make `import MofuSchema` work. */
export function buildSwiftPackage(dir = '.build/swift', flags = []) {
  mkdirSync(dir, { recursive: true })
  execFileSync('swiftc', ['-swift-version', '6', '-warnings-as-errors', ...flags, '-wmo', '-parse-as-library', '-static',
    '-emit-library', '-emit-module', '-module-name', 'MofuSchema', '-emit-module-path', dir + '/MofuSchema.swiftmodule',
    '-o', dir + '/libMofuSchema.a', ...globSync('native/swift/Sources/MofuSchema/**/*.swift')], { stdio: ['ignore', 'inherit', 'inherit'] })
  return ['-I', dir, '-L', dir, '-lMofuSchema']
}

if (argv[1] === fileURLToPath(import.meta.url)) buildSwiftPackage()
