import { chromium, firefox, webkit, type Page } from 'playwright-core'
import assert from 'node:assert/strict'
export const base = new URL(process.env.BASE || 'http://127.0.0.1:8787').origin
export const engine = process.env.BROWSER ?? 'chrome'
export const launch = () =>
  engine === 'webkit'
    ? webkit.launch()
    : engine === 'firefox'
      ? firefox.launch()
      : chromium.launch({ channel: engine })

export async function openPage(page: Page, path: string) {
  const response = await page.goto(base + path, { waitUntil: 'load', timeout: 35000 })
  assert.equal(response?.status(), 200, path)
  assert.equal(new URL(page.url()).origin, base)
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await checkWidth(page)
}
export async function checkWidth(page: Page) {
  const extra = await page.evaluate(
    () => Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - innerWidth,
  )
  assert(extra <= 1, page.url() + ' extends ' + extra + 'px beyond ' + page.viewportSize()?.width)
}
