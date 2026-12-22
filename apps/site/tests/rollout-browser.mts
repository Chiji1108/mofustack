import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { base, launch } from './browser.mts'

// Simulate an open tab on one version requesting all of its assets from the other.
// Intercept only the initial document. CSS, chunks, fonts and workers must load from BASE.
const dir = process.env.HTML_DIST
assert(dir, 'Specify HTML_DIST for the version opposite the one served at BASE')
const rules = readFileSync(join(dir, '_headers'), 'utf8').split('\n')
const browser = await launch()
try {
  for (const path of ['/', '/ja/playground']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, serviceWorkers: 'block' })
    const failures: string[] = []
    const scripts = new Set<string>()
    page.on('pageerror', (error) => failures.push(error.message))
    page.on('requestfailed', (req) => failures.push(req.url() + ' ' + req.failure()?.errorText))
    page.on('console', (m) => {
      if (m.type() === 'error') failures.push(m.text())
    })
    page.on('response', (res) => {
      if (res.status() >= 400) failures.push(res.status() + ' ' + res.url())
      if (res.url().endsWith('.js') && res.url().startsWith(base + '/assets/')) scripts.add(res.url())
    })
    const policy = rules[rules.indexOf(path) + 1]?.trim().match(/^Content-Security-Policy: (.+)$/i)?.[1]
    assert(policy && rules.includes(path), 'Missing CSP for ' + path)
    const html = readFileSync(join(dir, path === '/' ? 'index.html' : path.slice(1) + '.html'))
    let matched = false
    await page.route(
      base + path,
      (route) => {
        assert(route.request().isNavigationRequest())
        matched = true
        return route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          headers: { 'content-security-policy': policy },
          body: html,
        })
      },
      { times: 1 },
    )
    try {
      await page.goto(base + path, { waitUntil: 'networkidle' })
      assert(matched && scripts.size > 0, 'Expected staged HTML and live scripts')
      if (path === '/') {
        await page.locator('.destination .switches button:last-child').click()
        const avatar = page.locator('.mini-form input').nth(1)
        await avatar.fill('🐾🐾')
        await page.locator('.mini-form .invalid').waitFor()
        await avatar.fill('🇯🇵')
        await page.locator('.mini-form button[type="submit"]').click()
        await page.locator('.mini-form .valid').waitFor()
      } else {
        const output = page.locator('.output-column[aria-busy="false"] .cm-content')
        await output.filter({ hasText: 'struct Profile' }).waitFor()
        await page.locator('.output-views button:nth-child(2)').click()
        await output.filter({ hasText: 'avatar?: string' }).waitFor()
        await page.locator('.output-views button:nth-child(5)').click()
        await output.filter({ hasText: 'pub struct Profile' }).waitFor()
      }
      assert.deepEqual(failures, [])
      console.log(dir + path, 'loaded', scripts.size, 'scripts from', base, 'and passed interactive checks')
    } catch (error) {
      console.error(failures)
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
