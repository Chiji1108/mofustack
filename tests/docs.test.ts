import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { examples } from './guide.ts'

test('copying the TypeScript snippets from the guides produces working modules', t => {
  mkdirSync('.build', { recursive: true })
  const cwd = mkdtempSync(resolve('.build/guide-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const readme = examples('README.md', 'ts').join('\n')
  const [schema, main, config] = examples('docs/quickstart.md', 'ts')
  assert(schema && main && config)
  writeFileSync(cwd + '/profile.ts', readme + '\nconsole.log(issue?.code, saved.age)\n')
  writeFileSync(cwd + '/mofu.schema.ts', schema)
  writeFileSync(cwd + '/main.ts', main)
  writeFileSync(cwd + '/mofu.config.ts', config)
  const pages = ['values', 'text', 'forms'].map(page => {
    const source = examples('docs/' + page + '.md', 'ts').join('\n')
    assert(source, 'Missing examples in ' + page)
    writeFileSync(cwd + '/' + page + '.ts', source)
    return page + '.ts'
  })
  const options = { cwd, encoding: 'utf8' } as const
  execFileSync(resolve('node_modules/.bin/tsc'), [
    '--ignoreConfig', '--noEmit', '--types', 'node', '--allowImportingTsExtensions', '--target', 'ES2023', '--module', 'NodeNext',
    '--exactOptionalPropertyTypes', '--strict', 'profile.ts', 'main.ts', 'mofu.config.ts', ...pages,
  ], options)
  assert.equal(execFileSync(process.execPath, ['profile.ts'], options).trim(), 'type.integer 32')
  assert.equal(execFileSync(process.execPath, ['main.ts'], options).trim(), 'type.integer\ncompare.gte\n32')
  for (const file of pages) execFileSync(process.execPath, [file], options)
  const cli = resolve('packages/cli/bin/mofu.mjs')
  for (const extra of [[], ['--check']]) execFileSync(process.execPath, [cli, 'generate', ...extra], options)
})

test('documentation links to local examples and files resolve', () => {
  for (const file of ['README.md', 'experiments/interop/README.md', ...readdirSync('docs').filter(f => f.endsWith('.md')).map(f => 'docs/' + f)]) {
    const content = readFileSync(file, 'utf8')
    for (const [, path, hash] of content.matchAll(/(?:\]\(|src=")([^)"#\s]*)(?:#([^)"\s]+))?/g)) {
      if (path?.startsWith('https://')) continue
      const target = path ? resolve(dirname(file), path) : file
      assert(existsSync(target), `${file} refers to a missing path: ${path}`)
      if (hash && target.endsWith('.md')) {
        const headings = readFileSync(target, 'utf8').matchAll(/^#{1,6} +(.+)$/gm)
        const ids = Array.from(headings, m => m[1]!.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'))
        assert(ids.includes(hash), `${file} refers to a missing heading: ${path}#${hash}`)
      }
    }
  }
})
