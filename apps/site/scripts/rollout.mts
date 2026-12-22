import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import assert from 'node:assert/strict'
import { origin } from '../src/pages.ts'

// Both inputs are reviewed dist/client builds. Never include dist/server, dotfiles or symlinks.
function inventory(dir: string) {
  const files = new Map<string, string>()
  for (const item of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const source = join(item.parentPath, item.name)
    const path = relative(dir, source).replaceAll('\\', '/')
    assert(!item.name.startsWith('.') && !item.isSymbolicLink(), 'Unexpected entry ' + path)
    if (item.isDirectory()) continue
    assert(
      item.isFile() &&
        (path === '_headers' || /\.(png|ico|svg|woff2|webp|css|js|html|json|md|xml|txt)$/.test(path)),
      'Unexpected asset ' + path,
    )
    if (path.startsWith('assets/')) {
      assert(/^assets\/[\w.-]+-[\w-]{8}\.(css|js|woff2)$/.test(path), 'Expected content hash in ' + path)
    }
    files.set(path, source)
  }
  assert(files.has('_headers') && files.has('index.html') && files.has('ja.html'), 'Missing pages or headers')
  assert(
    readFileSync(join(dir, 'robots.txt'), 'utf8').includes(origin + '/sitemap.xml'),
    'Check the site origin',
  )
  assert(
    files.has('licenses.md') && !files.has('licenses-transition.md'),
    'Use the clean build with its notices',
  )
  return files
}

export function stage(previous: string, current: string, output: string) {
  const before = inventory(previous)
  const after = inventory(current)
  const shared = new Map<string, string>()
  for (const files of [before, after]) {
    for (const [path, source] of files) {
      if (!path.startsWith('assets/')) continue
      const other = shared.get(path)
      if (other) assert(readFileSync(source).equals(readFileSync(other)), 'Different bytes at ' + path)
      shared.set(path, source)
    }
  }
  assert(shared.size, 'Missing hashed files')
  mkdirSync(output) // A release is immutable. Pick another label if this one already exists.
  for (const [name, pages] of [
    ['prepare', before],
    ['activate', after],
  ] as const) {
    const assets = new Map([...pages, ...shared])
    const other = name === 'prepare' ? after : before
    assets.set('licenses-transition.md', other.get('licenses.md')!)
    for (const [path, source] of assets) {
      const target = join(output, name, path)
      mkdirSync(dirname(target), { recursive: true })
      copyFileSync(source, target)
    }
  }
  return shared.size
}

if (import.meta.main) {
  const [previous, label] = process.argv.slice(2)
  assert(
    previous && label && /^[A-Za-z0-9][\w.-]{0,70}$/.test(label),
    'Usage: npm run stage -- <last clean dist/client> <new label>',
  )
  const dir = '.build/rollouts'
  mkdirSync(dir, { recursive: true })
  const count = stage(previous, 'dist/client', join(dir, label))
  console.log(
    'Prepared ' + count + ' hashed assets per phase in ' + join(dir, label) + '/{prepare,activate}. No upload.',
  )
}
