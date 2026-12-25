// Generate the models that the native test packages use. Cargo reads every package of a workspace before it builds one,
// so each script that builds there has to call this first.
import { execFileSync } from 'node:child_process'
import { argv, execPath } from 'node:process'
import { fileURLToPath } from 'node:url'

const configs = ['tests/fixtures', 'tests/fixtures/enum', 'tests/fixtures/plain', 'examples/reactions']

export function generateFixtures() {
  for (const args of [[], ['--check']]) {
    for (const config of configs) {
      execFileSync(execPath, ['packages/cli/bin/mofu.mjs', 'generate', '--config', config + '/mofu.config.ts', ...args],
        { stdio: ['ignore', 'pipe', 'inherit'] })
    }
  }
}

if (argv[1] === fileURLToPath(import.meta.url)) generateFixtures()
