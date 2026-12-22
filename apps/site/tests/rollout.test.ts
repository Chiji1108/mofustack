import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { stage } from '../scripts/rollout.mts'
import { origin } from '../src/pages.ts'

test('old and new HTML can both load the matching modules during either rollout phase', (t) => {
  mkdirSync('.build', { recursive: true })
  const root = mkdtempSync('.build/staging-')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const read = (path: string) => readFileSync(join(root, path), 'utf8')
  const write = (path: string, value: string) => writeFileSync(join(root, path), value)
  for (const [version, hash] of [
    ['old', '11111111'],
    ['new', '22222222'],
  ] as const) {
    mkdirSync(join(root, version, 'assets'), { recursive: true })
    write(version + '/licenses.md', version)
    write(version + '/robots.txt', 'Sitemap: ' + origin + '/sitemap.xml')
    for (const entry of ['_headers', 'index.html', 'ja.html']) write(version + '/' + entry, version)
    write(version + '/assets/app-' + hash + '.js', version)
    write(version + '/assets/font-33333333.woff2', 'shared')
  }
  write('old/retired.html', 'old docs')
  const build = () => stage(join(root, 'old'), join(root, 'new'), join(root, 'release'))
  assert.equal(build(), 3)
  for (const [phase, version] of [
    ['prepare', 'old'],
    ['activate', 'new'],
  ]) {
    const prefix = 'release/' + phase + '/'
    for (const entry of ['index.html', 'ja.html', '_headers']) assert.equal(read(prefix + entry), version)
    assert.equal(read(prefix + 'licenses.md'), version)
    assert.notEqual(read(prefix + 'licenses-transition.md'), version)
    assert.equal(read(prefix + 'assets/app-11111111.js'), 'old')
    assert.equal(read(prefix + 'assets/app-22222222.js'), 'new')
    assert.equal(existsSync(join(root, prefix, 'retired.html')), phase === 'prepare')
  }
  assert.throws(build, /EEXIST/)
  write('old/assets/font-33333333.woff2', 'collision')
  assert.throws(build, /Different bytes/)
  write('new/assets/app.js', 'mutable')
  assert.throws(build, /content hash/)
  write('old/.env', 'unexpected')
  assert.throws(build, /Unexpected entry/)
})
