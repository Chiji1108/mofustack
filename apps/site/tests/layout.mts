import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { base, launch, engine } from './browser.mts'
const routes: string[] = JSON.parse(readFileSync('src/generated/urls.json', 'utf8'))
const widths = [320, 360, 390, 540, 700, 768, 820, 912, 982, 1024, 1172, 1280, 1440, 1920]
const results = new Map<string, string>()
const record = (message: string, detail: string) => {
  if (!results.has(message)) {
    results.set(message, detail)
    console.warn(message, detail)
  }
}
const browser = await launch()
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 }, reducedMotion: 'reduce' })
  const pending = routes.slice()
  const inspect = async () => {
    const page = await context.newPage()
    page.on('pageerror', (e) => record('page error ' + e.message.slice(0, 130), page.url()))
    page.on('console', (msg) => {
      if (msg.type() === 'error') record('console ' + msg.text().slice(0, 130), page.url())
    })
    page.on('response', (response) => {
      if (response.status() >= 400) record('HTTP ' + response.status() + ' ' + response.url(), page.url())
    })
    while (pending.length) {
      const path = pending.shift()!
      await page.goto(base + path, { waitUntil: 'load', timeout: 30000 })
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      if (path.endsWith('playground')) await page.locator('.output-column .cm-content').waitFor()
      for (const width of widths) {
        await page.setViewportSize({ width, height: width > 900 ? 900 : 844 })
        const problems = await page.evaluate(async (target) => {
          if (innerWidth !== target) throw new Error('Browser did not apply viewport size')
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const errors: string[] = []
          const doc = document.documentElement
          if (doc.scrollWidth > innerWidth + 1) errors.push('page extends beyond viewport')
          if ([...document.images].some((img) => img.complete && !img.naturalWidth)) errors.push('broken image')
          for (const selector of [
            '.switches',
            '.mast-inner',
            '.intro-copy',
            '.lab-bar',
            '.file-tools',
            '.doc-bar',
            '.block-top',
            '.gen-options',
            '.mini-form',
            '.play-top',
            '.state-view table',
            '.pitch .actions',
            '.quick-choices',
            '.tools',
          ]) {
            for (const item of document.querySelectorAll<HTMLElement>(selector)) {
              if (item.offsetWidth > 0 && item.scrollWidth > item.clientWidth + 3)
                errors.push(selector + ' clips content')
            }
          }
          for (const editor of document.querySelectorAll('.cm-editor')) {
            const first = editor.querySelector('.cm-line')
            const number = Array.from(editor.querySelectorAll('.cm-lineNumbers .cm-gutterElement')).find(
              (el) => el.textContent === '1',
            )
            if (
              first &&
              number &&
              Math.abs(first.getBoundingClientRect().top - number.getBoundingClientRect().top) > 1
            )
              errors.push('Editor line numbers misaligned')
          }
          for (const table of document.querySelectorAll<HTMLElement>('.article .table-scroll')) {
            if (table.scrollWidth > table.clientWidth + 1) errors.push('Guide table overflows by default')
          }
          const nav = document.querySelector<HTMLElement>('.mast-actions')
          if (nav && nav.getBoundingClientRect().right > innerWidth) errors.push('header overflow')
          return errors
        }, width)
        for (const problem of problems) record(path + ' ' + problem, width + 'px')
      }
    }
    await page.close()
  }
  await Promise.all([inspect(), inspect(), inspect()])
  await context.close()
} finally {
  await browser.close()
}
console.log(
  engine,
  routes.length +
    ' pages × ' +
    widths.length +
    ' viewport widths from 320 to 1920. ' +
    results.size +
    ' problems.',
)
assert.equal(results.size, 0)
