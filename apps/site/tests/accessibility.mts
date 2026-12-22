import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { launch, openPage, engine } from './browser.mts'

const browser = await launch()
const pages = [
  '/',
  '/ja',
  '/schema',
  '/ja/forms',
  '/orm',
  '/ja/sync',
  '/examples',
  '/ja/benchmarks',
  '/docs',
  '/ja/docs/start',
  '/docs/generate',
  '/ja/docs/api',
  '/docs/types',
  '/docs/errors',
  '/playground',
  '/ja/playground?view=validate',
  '/playground?tab=forms',
  '/ja/playground?tab=values&kind=emoji',
]
const report = new Set<string>()
let tested = 0
try {
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1380, height: 900 },
      colorScheme: mobile ? 'dark' : 'light',
      reducedMotion: 'reduce',
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(8500)
    const audit = async (path: string) => {
      const labels = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
      const data = await new AxeBuilder({ page }).withTags(labels).analyze()
      for (const problem of data.violations) {
        for (const node of problem.nodes.slice(0, 2)) {
          const issue =
            problem.id + ' | ' + node.target.join(' ') + ' | ' + node.failureSummary?.split('\n').at(-1)
          if (!report.has(issue)) console.log(path, mobile ? 'mobile' : 'desktop', issue)
          report.add(issue)
        }
      }
      tested++
    }
    for (const path of pages) {
      await openPage(page, path)
      if (path.includes('tab=values')) await page.locator('.value-fields').waitFor()
      else if (path.includes('tab=forms')) await page.locator('.ticket-fields').waitFor()
      else if (path.includes('playground'))
        await page.locator('.output-column[aria-busy="false"] .cm-editor, .validation-pane').first().waitFor()
      await audit(path)
      if (path === '/') {
        await page.locator('.find').click()
        await page.locator('dialog input').fill('emoji')
        await page.locator('#result-0').waitFor()
        await audit(path + ' search')
        await page.keyboard.press('Escape')
        await page.locator('.destination .switches button').last().click()
        await page.locator('.mini-form input').first().waitFor()
        await audit(path + ' mini form')
      }
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}
console.log(
  engine,
  tested + ' WCAG A/AA checks across two layouts. ' + report.size + ' unique reported issues.',
)
assert.equal(report.size, 0)
