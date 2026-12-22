import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { launch, openPage, base } from './browser.mts'

const browser = await launch()
const paths = [
  '/',
  '/ja',
  '/docs/start',
  '/ja/docs/generate',
  '/playground?tab=forms',
  '/playground?tab=values&kind=emoji',
  '/playground',
  '/playground?view=types',
]
let typed = false
console.log(
  'Cold Chrome observations, ' + base + '. Local gzip estimates for the current build. No field data.',
)
try {
  for (const path of paths) {
    const mobile = path.startsWith('/ja') || path.includes('tab=')
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 860 },
      locale: mobile ? 'ja-JP' : 'en-US',
    })
    const files = new Set<string>()
    const issues: string[] = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.origin !== base) issues.push('unexpected origin ' + url.origin)
      if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/brand/')) files.add(url.pathname)
    })
    page.on('worker', (w) => files.add(new URL(w.url()).pathname))
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text())
    })
    await page.addInitScript(() => {
      const snapshot = { lcp: 0, cls: 0 }
      Object.assign(window, { snapshot })
      new PerformanceObserver((entries) => {
        for (const e of entries.getEntries()) snapshot.lcp = e.startTime
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver((entries) => {
        for (const e of entries.getEntries())
          if ('value' in e && !Reflect.get(e, 'hadRecentInput')) snapshot.cls += Number(e.value)
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await openPage(page, path)
    const editor = path === '/playground' || path.includes('view=types')
    if (editor) await page.locator('.output-column[aria-busy="false"] .cm-content').waitFor()
    if (path.includes('tab=forms')) await page.locator('.ticket-fields').waitFor()
    if (path.includes('tab=values')) await page.locator('.value-fields').waitFor()
    await page.waitForLoadState('networkidle')
    const snapshot = await page.evaluate(() => Reflect.get(window, 'snapshot') as { lcp: number; cls: number })
    const bundle = [...files]
    const uses = (fragment: string) => bundle.some((name) => name.includes(fragment))
    const approx = bundle.filter((f) => f.endsWith('.js')).map((file) => 'dist/client' + file)
    const js = approx.every((f) => existsSync(f))
      ? Math.round(approx.reduce((acc, file) => acc + gzipSync(readFileSync(file)).length, 0) / 1024)
      : 'n/a'
    const typeCompiler = uses('types.worker-')
    typed ||= typeCompiler
    console.log(
      path,
      'JS (KiB gzip)',
      js,
      'LCP ms',
      Math.round(snapshot.lcp),
      'layout shifts',
      snapshot.cls.toFixed(4),
      'editor',
      uses('/editor-'),
      'TS compiler',
      typeCompiler,
    )
    assert.deepEqual(issues, [], path)
    assert.equal(typeCompiler, path.includes('view=types'))
    assert.equal(uses('/editor-'), editor, path)
    assert.equal(uses('generator.worker-'), editor, path)
    assert(!uses('profile-files-') && !uses('mini-form-'))
    await page.close()
  }
} finally {
  await browser.close()
}
assert(typed)
