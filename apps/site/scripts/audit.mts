import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { origin } from '../src/pages.ts'
import { inLocale, locales, routeOf, localeOf } from '../src/locale.ts'
import { keys } from '../src/play/catalog.ts'
import type { SearchResult } from '../src/guide.ts'

const out = 'dist/client'
const read = (file: string) => readFileSync(out + '/' + file, 'utf8')
const routes: string[] = JSON.parse(readFileSync('src/generated/urls.json', 'utf8'))
const docs = routes.filter((path) => routeOf(path).startsWith('/docs'))
const markup = new Map(
  routes.map((route) => [
    route,
    read((route === '/' ? 'index' : route.slice(1)) + '.html').replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/gi,
      '',
    ),
  ]),
)
const external = new Set<string>()
const errors: string[] = []
let links = 0
function test(ok: boolean, note: string) {
  if (!ok) errors.push(note)
}
function url(raw: string, from: string) {
  const href = raw.replaceAll('&#x26;', '&').replaceAll('&amp;', '&')
  const dest = new URL(href, origin + from)
  const { pathname, hash, searchParams } = dest
  const detail = from + ' → ' + href
  if (dest.origin !== origin) {
    test(dest.protocol === 'https:', detail)
    external.add(dest.href)
    return
  }
  links++
  const body = markup.get(pathname)
  if (body) {
    if (hash) test(body.includes('id="' + decodeURIComponent(hash.slice(1)) + '"'), detail)
    if (routeOf(pathname) === '/playground') {
      for (const [key, value] of searchParams) {
        const valid: Record<string, readonly string[]> = {
          example: keys,
          view: ['swift', 'kotlin', 'rust', 'cargo', 'validate', 'json', 'ir', 'types'],
          tab: ['schema', 'forms', 'values'],
          kind: ['emoji', 'decimal', 'integer', 'instant', 'equality'],
        }
        test(!!valid[key]?.includes(value), detail)
      }
    }
  } else test(pathname !== '/' && existsSync(out + pathname) && /\.[a-z0-9]+$/i.test(pathname), detail)
}
const sitemap = read('sitemap.xml')
const llms = read('llms.txt')
assert.equal(sitemap.match(/<loc>/g)?.length, routes.length)
assert(read('robots.txt').includes(origin + '/sitemap.xml'))
for (const [path, body] of markup) {
  const lang = localeOf(path)
  const route = routeOf(path)
  const title = body.match(/<title>([^<]+)<\/title>/)?.[1]
  test(!!title?.includes('MofuStack'), path + ' title')
  test(body.includes('name="description"'), path + ' missing description')
  test(body.includes('property="og:url" content="' + origin + path + '"'), path + ' social URL')
  test(
    body.includes(
      'property="og:image" content="' +
        origin +
        inLocale(lang, '/og.png').replace('/ja/og.png', '/og-ja.png') +
        '"',
    ),
    path + ' social image',
  )
  test(sitemap.includes('<loc>' + origin + path + '</loc>'), path + ' sitemap')
  const ids = [...body.matchAll(/\sid="([^"]*)"/gi)].map((m) => m[1]!)
  test(new Set(ids).size === ids.length, path + ' duplicate id')
  for (const l of locales) {
    test(
      body.toLowerCase().includes('hreflang="' + l + '" href="' + origin + inLocale(l, route) + '"'),
      path + ' locale ' + l,
    )
  }
  for (const m of body.matchAll(/\b(?:href|src)="([^"]+)"/gi)) url(m[1]!, path)
  if (docs.includes(path)) {
    const md = route === '/docs' ? path + '/index.md' : path + '.md'
    const source = read(md.slice(1))
    test(!/\{\{| \[#[a-z-]+\]$/.test(source), md + ' template marker')
    test(llms.includes('(' + origin + md + ')'), md + ' llms.txt')
    test(read(inLocale(lang, '/llms-full.txt').slice(1)).includes(source), md + ' full text')
    for (const m of source.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)) url(m[1]!, md)
    test(!source.includes('](/'), md + ' root-relative Markdown links')
  }
}
for (const lang of locales) {
  const index: SearchResult[] = JSON.parse(read('search-' + lang + '.json'))
  for (const row of index) {
    url(row.href, '/search-' + lang + '.json')
    test(localeOf(row.href) === lang, row.href + ' index in wrong locale')
  }
  for (const term of [
    'format.emoji',
    'integer.minimum',
    'sameValue',
    'toSafeNumber',
    'allowUnqualified',
    'commit',
    'toIR',
  ]) {
    test(
      index.some((row) => row.text.includes(term)),
      lang + ' index missing ' + term,
    )
  }
  test(new Set(index.map((row) => row.href)).size === index.length, lang + ' duplicate index entry')
}
if (errors.length) throw Error('Check site content\n' + [...new Set(errors)].join('\n'))
console.log(
  'Checked ' +
    links +
    ' internal URLs and fragments across ' +
    routes.length +
    ' pages, ' +
    docs.length +
    ' Markdown guides, both search indexes and the sitemap. ' +
    external.size +
    ' external links.',
)
