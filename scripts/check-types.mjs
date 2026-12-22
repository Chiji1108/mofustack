// Check the consumer-facing declarations with old and current compilers, independently of CLI tooling.
import { execFileSync } from 'node:child_process'

const compilers = [
  '.build/ts-compat/node_modules/ts5/bin/tsc',
  '.build/ts-compat/node_modules/ts6/bin/tsc',
  'node_modules/typescript/bin/tsc',
]
for (const file of compilers) {
  const run = (...args) => execFileSync(process.execPath, [file, ...args], { stdio: 'inherit' })
  run('--version')
  const config = ['-p', 'tests/tsconfig.types.json']
  run(...config)
  run(...config, '--module', 'ESNext', '--moduleResolution', 'Bundler')
  console.log('Passed inference and type errors with NodeNext and Bundler.')
}
