import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { unicodeLicense } from '@mofustack/schema/ir'
import { origin } from '../src/pages.ts'
import { localeOf } from '../src/locale.ts'

const root = 'dist/client'
const read = (path: string) => readFileSync(path, 'utf8')
const routes: string[] = JSON.parse(read('src/generated/urls.json'))
const revalidate = '  Cache-Control: public, max-age=0, must-revalidate'
const headers = [
  '/*',
  // Keep the HTML and its per-page script hashes intact at the edge, including the fallback page.
  revalidate + ', no-transform',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
  '  Cross-Origin-Opener-Policy: same-origin',
  // Keep compression for data, images, fonts, scripts and CSS. Detach the broader rule first.
  ...['md', 'txt', 'xml', 'json'].flatMap((ext) => ['/*.' + ext, '  ! Cache-Control', revalidate]),
  '/assets/*',
  '  ! Cache-Control',
  '  Cache-Control: public, max-age=31536000, immutable',
  "  Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",
  '/brand/*',
  '  ! Cache-Control',
  '  Cache-Control: public, max-age=86400',
]
const htmlFiles = new Set<string>(['404.html'])
for (const path of routes) {
  const name = (path === '/' ? 'index' : path.slice(1)) + '.html'
  const body = read(root + '/' + name)
  htmlFiles.add(name)
  assert(body.includes('<html lang="' + localeOf(path) + '"'), 'Locale missing for ' + path)
  assert(body.includes('rel="canonical" href="' + origin + path + '"'), 'Incorrect canonical URL for ' + path)
  assert.equal(body.match(/<h1[ >]/g)?.length, 1, path + ' must have one h1')
  const hashes = new Set<string>()
  for (const [, attributes, source] of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (attributes?.includes('src=')) {
      assert(attributes.includes('src="/assets/'))
      continue
    }
    const hash = createHash('sha256').update(source!.replaceAll('\r\n', '\n')).digest('base64')
    hashes.add("'sha256-" + hash + "'")
  }
  assert(hashes.size > 0, 'Check hydration payload for ' + path)
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "script-src 'self' " + [...hashes].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self'",
    "connect-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
  ]
  headers.push(path, '  Content-Security-Policy: ' + policy.join('; '))
}
assert(headers.every((s) => s.length < 2000))
assert(headers.filter((s) => s.startsWith('/')).length <= 100)
writeFileSync(root + '/_headers', headers.join('\n') + '\n')

const notices = [
  read(root + '/licenses.md')
    .split('## TypeScript compiler and standard declarations')[0]!
    .trimEnd(),
  '## TypeScript compiler and standard declarations\n',
  read('node_modules/ts-browser/LICENSE.txt'),
  read('node_modules/ts-browser/ThirdPartyNoticeText.txt'),
  '## Geist Mono\n',
  read('node_modules/@fontsource-variable/geist-mono/LICENSE'),
  '## @babel/parser\n',
  read('node_modules/@babel/parser/LICENSE'),
  '## Unicode Emoji data\n',
  unicodeLicense,
  '## Language marks\n',
  'Simple Icons (CC0). The original trademarks belong to their respective owners. https://simpleicons.org',
]
writeFileSync(root + '/licenses.md', notices.join('\n\n'))
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((x) => !x.isDirectory())
for (const entry of files) {
  const file = entry.parentPath + '/' + entry.name
  assert(entry.isFile() && !entry.name.startsWith('.'), 'Unexpected asset ' + file)
  if (file.endsWith('.html')) assert(htmlFiles.delete(file.slice(root.length + 1)), 'Unexpected HTML ' + file)
  assert(
    file.endsWith('/_headers') || /\.(png|ico|svg|woff2|webp|css|js|html|json|md|xml|txt)$/.test(file),
    'Check asset ' + file,
  )
  if (!/\.(png|ico|woff2|webp)$/.test(file)) {
    assert(
      !/(?:\/Users\/|(?<![\w])\/home\/[\w.-]+\/|BEGIN (?:RSA )?PRIVATE KEY|[\w-]+\.[\w-]+\.workers\.dev|localhost:\d+)/.test(
        read(file),
      ),
      'Inspect local paths or data in ' + file,
    )
  }
}
assert.equal(htmlFiles.size, 0)
console.log(
  'Checked ' +
    routes.length +
    ' pages, wrote per-page script hashes and reviewed ' +
    files.length +
    ' public assets.',
)
