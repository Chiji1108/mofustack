import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading'
import { remarkGfm } from 'fumadocs-core/mdx-plugins/remark-gfm'
import { remarkStructure } from 'fumadocs-core/mdx-plugins/remark-structure'
import { toHtml } from 'hast-util-to-html'
import { visit } from 'unist-util-visit'
import type { Root } from 'hast'
import { createHighlighter } from 'shiki'
import { siKotlin, siRust, siSwift, siTypescript } from 'simple-icons'
import { catalog as messages, toIR } from '@mofustack/schema/ir'
import { VFile } from 'vfile'
import { emit } from '@mofustack/cli/emit'
import { icons } from './icons.mts'
import { snapshot } from './measurements.mts'
import { recipes } from '../src/recipes.ts'
import { origin, pages } from '../src/pages.ts'
import { locales, inLocale, localize, type Locale } from '../src/locale.ts'
import { sections, docPath, type Block, type DocEntry, type SearchResult } from '../src/guide.ts'
import { config, languages, nativeFiles, samples } from '../src/play/catalog.ts'
import { declarations } from '../src/play/declarations.ts'

const read = (path: string) => readFileSync(path, 'utf8')
function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true })
  if (!existsSync(path) || read(path) !== content) writeFileSync(path, content)
}
const save = (name: string, value: unknown) => write(`src/generated/${name}.json`, JSON.stringify(value))

// Only generated artifacts go into these paths. Remove obsolete pages from past builds.
for (const dir of ['public/docs', 'public/ja/docs', 'src/generated/docs']) {
  if (existsSync(dir)) rmSync(dir, { recursive: true })
}
for (const { slug, path, hex } of [siTypescript, siKotlin, siSwift, siRust]) {
  const logo = slug === 'kotlin' ? 'url(#k)' : slug === 'rust' ? '#222235' : '#' + hex
  const fill =
    slug === 'kotlin'
      ? '<defs><linearGradient id="k" x1="0%" y1="100%" x2="90%" y2="0%"><stop stop-color="#6e38ff"/><stop offset=".55" stop-color="#bd31ed"/><stop offset="1" stop-color="#ff375a"/></linearGradient></defs>'
      : ''
  const backing =
    slug === 'typescript' || slug === 'swift' ? '<rect width="24" height="24" rx="6" fill="#fff"/>' : ''
  write(
    `public/brand/marks/${slug}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${fill}${backing}<path d="${path}" fill="${logo}" fill-rule="evenodd"/></svg>`,
  )
}

await icons()
const templates = '../../packages/cli/native'
const native = Object.fromEntries(
  readdirSync(templates)
    .sort()
    .filter((n) => /\.(swift|kt|rs)$/.test(n))
    .map((n) => [n, read(templates + '/' + n)]),
)
save('templates', native)

const types: Record<string, string> = {}
for (const name of ['schema', 'forms']) {
  const path = '../../packages/' + name + '/dist'
  for (const file of readdirSync(path))
    if (file.endsWith('.d.ts')) types['/' + name + '/' + file] = read(path + '/' + file)
}
const libDir = 'node_modules/ts-browser/lib'
const addLib = (name: string) => {
  const key = '/lib/lib.' + name + '.d.ts'
  if (key in types) return
  const text = read(libDir + '/lib.' + name + '.d.ts')
  types[key] = text
  for (const m of text.matchAll(/<reference lib="([\w.]+)"/g)) addLib(m[1]!)
}
addLib('es2023')
save('declarations', types)

const highlighter = await createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: ['ts', 'tsx', 'swift', 'kotlin', 'rust', 'bash', 'json', 'toml', 'protobuf', 'sql'],
})
function codeSample(code: string, lang: string) {
  const html = highlighter
    .codeToHtml(code, {
      lang,
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
      tabindex: false,
    })
    .replace(/--shiki-light:#D73A49/g, '--shiki-light:#9a319f')
    .replace(/--shiki-light:#6F42C1/g, '--shiki-light:#5341c8')
    .replace(/--shiki-light:#032F62/g, '--shiki-light:#036c62')
    .replace(/--shiki-light:#005CC5/g, '--shiki-light:#1558b7')
    .replace(/--shiki-light:#6A737D/gi, '--shiki-light:#5a667e')
    .replace(/--shiki-dark:#6A737D/gi, '--shiki-dark:#a4acc2')
  return { code, html, lang }
}
save('snapshot', snapshot)
save('recipes', { schema: codeSample(recipes.schema, 'ts'), forms: codeSample(recipes.forms, 'ts') })
const example = samples.profile.source
const { values, moduleText } = declarations(example)
const ir = toIR(values)
const files = emit(ir, languages, config, (file) => native[file]!)
const signature = (file: string, start: string, end: string, close: string) => {
  const text = files.get(file)!
  const first = text.indexOf(start)
  const last = text.indexOf(end, first)
  if (first === -1 || last < first) throw new Error('Check generated fields of ' + file)
  return text.slice(first, last) + close
}
save('profile-files', Object.fromEntries(languages.map((target) => [target, files.get(nativeFiles[target])!])))
save('profile', {
  typescript: { ...codeSample(example, 'ts'), code: moduleText },
  swift: codeSample(signature(nativeFiles.swift, 'public struct Profile', '\n\n', '\n    // …\n}'), 'swift'),
  kotlin: codeSample(signature(nativeFiles.kotlin, 'data class Profile(', ') {', ') {\n    // …\n}'), 'kotlin'),
  rust: codeSample(signature(nativeFiles.rust, 'pub struct Profile', '\n}', '\n}'), 'rust'),
})

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkHeading)
  .use(remarkStructure, { types: ['heading', 'paragraph', 'blockquote', 'table', 'code'] })
  .use(remarkRehype)
// Keep search local. A table contributes one row at a time and repeats the header.
function searchText(entries: { content: string }[]) {
  return entries
    .map((e) => e.content)
    .map((s) => (s.trimStart().startsWith('|') ? s.split('\n').at(-1)! : s))
    .join(' ')
    .replace(/[`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
const catalog: Record<Locale, DocEntry[]> = { en: [], ja: [] }
const urls: string[] = []
const canonical = new Map<string, string[]>()
const llms: string[] = [
  '# MofuStack',
  '',
  '> Mofu Schema validates data in TypeScript and generates models and validators for Swift, Kotlin, and Rust. Mofu Forms keeps editable text separate from saved models. The packages are unreleased. Mofu ORM and Mofu Sync are planned.',
  '',
]
for (const lang of locales) {
  const { t, url } = localize(lang)
  const full: string[] = []
  const search: SearchResult[] = []
  const listing = Object.entries(pages(t))
  for (const [path, entry] of listing) {
    urls.push(url(path))
    search.push({ href: url(path), title: entry.title, group: 'MofuStack', text: entry.description })
  }
  llms.push('## ' + t('English', '日本語'), '')
  const pending = new Set(readdirSync('content/' + lang).filter((n) => n.endsWith('.md')))
  for (const section of sections(t))
    for (const id of section.docs) {
      const file = id + '.md'
      if (!pending.delete(file)) throw new Error(`Missing content/${lang}/${file}`)
      const raw = read(`content/${lang}/${file}`)
        .trim()
        .replace('{{native-examples}}', () =>
          languages
            .map((language) => {
              const guide = read(`content/${lang}/${language}.md`)
              const lines = guide.split(String.fromCharCode(96).repeat(3))
              const block = lines.find((s) => s.startsWith(language + '\n'))
              if (!block) throw new Error('Missing example in ' + language)
              const marker = String.fromCharCode(96).repeat(3)
              return marker + block + marker
            })
            .join('\n\n'),
        )
        .replace('{{error-catalog}}', () =>
          [
            t('| Code | Message |', '| コード | 表示文 |'),
            '| --- | --- |',
            ...Object.entries(messages[lang]).map(
              ([key, message]) =>
                '| ' + String.fromCharCode(96) + key + String.fromCharCode(96) + ' | ' + message + ' |',
            ),
          ].join('\n'),
        )
      const head = /^# ([^\n]+)\n\n([^\n]+)\n\n/.exec(raw)
      if (!head) throw new Error('Expected h1 and a one-line introduction in ' + file)
      const path = url(docPath(id))
      const title = head[1]!
      const description = head[2]!
      const info = { id, title, description, path }
      urls.push(path)
      catalog[lang].push(info)
      const body = raw.slice(head[0].length)
      const data = new VFile({ value: body })
      const markdown = processor.parse(body)
      // Inline HTML is discarded by remark-rehype. Make an unquoted Vec<u8> fail the build.
      visit(markdown, 'html', (node) => {
        throw new Error(file + ':' + node.position?.start.line + ' Use code spans for ' + node.value)
      })
      const root: Root = await processor.run(markdown, data)
      const toc = data.data.toc ?? []
      const anchors = toc.map((row) => row.url)
      if (lang === 'en') canonical.set(id, anchors)
      else if (JSON.stringify(canonical.get(id)) !== JSON.stringify(anchors))
        throw new Error('Match heading IDs in ' + file)
      visit(root, 'element', (node, _index, parent) => {
        // Wrap a long chain before the dot on narrow screens, keeping clipboard text intact.
        if (node.tagName === 'code' && parent?.type === 'element' && parent.tagName !== 'pre') {
          const child = node.children[0]
          if (child?.type === 'text') {
            const parts = child.value.split(/(?=\.[A-Za-z])/)
            if (parts.length > 1) {
              node.children = []
              for (const part of parts) {
                if (node.children.length)
                  node.children.push({ type: 'element', tagName: 'wbr', properties: {}, children: [] })
                node.children.push({ type: 'text', value: part })
              }
            }
          }
        }
        if (node.tagName !== 'a') return
        const href = String(node.properties.href)
        if (href.startsWith('/') && !href.startsWith('//')) node.properties.href = url(href)
        else if (!href.startsWith('https://') && !href.startsWith('#'))
          throw new Error('Unsupported link ' + href)
      })
      const blocks: Block[] = []
      let heading: string | undefined
      for (const element of root.children) {
        if (element.type === 'text' && !element.value.trim()) continue
        const last = blocks.at(-1)
        if (element.type === 'element' && element.tagName === 'pre') {
          const code = element.children[0]
          if (code?.type !== 'element' || code.children[0]?.type !== 'text') throw new Error(file)
          const language = String(code.properties.className ?? '').replace('language-', '') || 'text'
          const sample = codeSample(code.children[0].value.trimEnd(), language)
          if (last && 'panes' in last && !last.panes.some((x) => x.lang === language)) last.panes.push(sample)
          else blocks.push({ panes: [sample] })
        } else {
          if (element.type === 'element' && /^h[2-6]$/.test(element.tagName))
            heading = String(element.properties.id)
          const html =
            element.type === 'element' && element.tagName === 'table'
              ? toHtml({
                  type: 'element',
                  tagName: 'div',
                  properties: {
                    className: ['table-scroll'],
                    tabIndex: 0,
                    role: 'region',
                    ariaLabelledBy: heading ? [heading] : undefined,
                  },
                  children: [element],
                })
              : toHtml(element)
          if (last && 'html' in last) last.html += '\n' + html
          else blocks.push({ html })
        }
      }
      save(`docs/${lang}-${id}`, { toc, blocks })
      const index = data.data.structuredData
      if (!index) throw new Error('Missing search content for ' + file)
      search.push({
        href: path,
        title,
        group: section.title,
        text: description + ' ' + searchText(index.contents.filter((c) => !c.heading)),
      })
      for (const h of index.headings)
        search.push({
          href: path + '#' + h.id,
          title: h.content,
          group: title,
          text: searchText(index.contents.filter((c) => c.heading === h.id)),
        })
      const md =
        raw
          .replace(/\]\((\/[^)]*)\)/g, (_, href: string) => '](' + origin + url(href) + ')')
          .replace(/ \[#[^\]]+\]$/gm, '') + '\n'
      const mdPath = url('/docs/' + file)
      write('public' + mdPath, md)
      full.push(md)
      llms.push(`- [${title}](${origin}${mdPath}) — ${description}`)
    }
  if (pending.size) throw new Error('Unlisted guides ' + [...pending].join(', '))
  llms.push('')
  write(`public/search-${lang}.json`, JSON.stringify(search))
  write('public' + url('/llms-full.txt'), full.join('\n'))
}
save('docs', catalog)
save('urls', urls)
write('public/llms.txt', llms.join('\n'))
write('public/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`)
const pairs = urls.map((path) => {
  const en = path.replace(/^\/ja(?=\/|$)/, '') || '/'
  const alt = [...locales, 'x-default' as const].map(
    (lang) =>
      `<xhtml:link rel="alternate" hreflang="${lang}" href="${origin}${inLocale(lang === 'x-default' ? 'en' : lang, en)}"/>`,
  )
  return `<url><loc>${origin}${path}</loc>${alt.join('')}</url>`
})
write(
  'public/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pairs.join('\n')}\n</urlset>\n`,
)
highlighter.dispose()
console.log(`Prepared ${urls.length} pages, native templates, Markdown and local search indexes.`)
