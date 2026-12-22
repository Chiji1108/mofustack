import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { base } from './browser.mts'

// Compare the same dist/client used for deployment. Use document requests to catch HTML rewrites.
const dir = resolve(process.env.SITE_DIST || 'dist/client')
const assets = readdirSync(dir, { recursive: true, encoding: 'utf8', withFileTypes: true })
  .filter((item) => item.isFile() && item.name !== '_headers')
  .map((item) => (item.parentPath + '/' + item.name).replaceAll('\\', '/').slice(dir.length))
assert(assets.includes('/index.html') && assets.includes('/404.html'))
const total = assets.length
const errors: string[] = []
let html = 0
let checked = 0
async function verify(file: string) {
  const isPage = file.endsWith('.html')
  const missing = file === '/404.html'
  const path = missing ? '/__missing-page__' : file === '/index.html' ? '/' : file.replace(/\.html$/, '')
  const headers = isPage
    ? { accept: 'text/html,application/xhtml+xml', 'Sec-Fetch-Dest': 'document' }
    : undefined
  const response = await fetch(base + path, { headers, redirect: 'error', signal: AbortSignal.timeout(25000) })
  assert.equal(response.status, missing ? 404 : 200)
  const body = Buffer.from(await response.arrayBuffer())
  assert(body.equals(readFileSync(dir + file)), 'Response differs from the build')
  const cache = response.headers.get('cache-control') ?? ''
  assert.equal(cache.match(/max-age=/g)?.length, 1, 'Check Cache-Control on ' + file)
  if (isPage) {
    html++
    assert(cache.includes('no-transform'), 'Edge rewrites may break the script hashes')
    if (!missing) {
      const csp = response.headers.get('content-security-policy') ?? ''
      assert(csp.includes("script-src 'self' 'sha256-") && csp.includes("worker-src 'self'"))
      assert(!csp.includes('unsafe-eval'))
    }
  } else {
    if (/\.(js|css|svg|txt|xml|json|md)$/.test(file)) {
      assert(!cache.includes('no-transform'), 'Check compression for ' + file)
    }
    if (file.startsWith('/assets/')) assert(cache.includes('immutable'))
  }
  if (file.endsWith('.md')) assert(response.headers.get('content-type')?.startsWith('text/markdown'))
  checked++
}

async function next() {
  while (assets.length) {
    const file = assets.shift()!
    try {
      await verify(file)
    } catch (error) {
      errors.push(file + ' ' + String(error))
    }
  }
}
await Promise.all(Array.from({ length: 4 }, next))
console.log(base, checked + '/' + total + ' assets, ' + html + ' HTML responses including 404.')
if (errors.length) throw Error(errors.join('\n'))
