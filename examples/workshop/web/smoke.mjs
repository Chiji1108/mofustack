import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, webkit, firefox } from 'playwright-core'

const dir = resolve('../../../.build/ui')
mkdirSync(dir, { recursive: true })
const engines = { chromium, webkit, firefox }
const name = process.env.BROWSER ?? 'chromium'
const engine = engines[name]
const browser = await engine.launch(name === 'chromium' && !existsSync(engine.executablePath())
  ? { channel: 'chrome' } : {})

try {
  for (const width of [1280, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: width > 500 ? 820 : 844 }, locale: 'en-US' })
    const errors = []
    page.on('pageerror', e => errors.push(e))
    await page.goto(new URL('dist/index.html', import.meta.url).href)
    const field = key => page.locator('#' + key)
    const save = page.locator('button[type=submit]')
    const screenshot = label => page.screenshot({ path: `${dir}/${name}-${width}-${label}.png`, fullPage: true })
    const noOverflow = async () => assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth), 'Horizontal scrolling at ' + width)
    await page.getByText('Edit workshop').waitFor()
    assert(await save.isDisabled())
    await noOverflow()
    await screenshot('ready')
    await field('email').fill('invalid')
    await field('capacity').fill('-')
    await field('endsOn').fill('2028-03-11')
    assert.equal(await page.locator('input[aria-invalid=true]').count(), 3)
    await save.click()
    assert(await field('email').evaluate(node => node === document.activeElement))
    assert.equal(await field('capacity').inputValue(), '-')
    await page.getByRole('button', { name: '日本語' }).click()
    assert.equal(await field('email-error').textContent(), 'メールアドレスを入力してください。')
    assert.equal(await field('endsOn-error').textContent(), '終了日は開始日以降を選んでください。')
    await noOverflow()
    await screenshot('errors')
    await field('capacity').fill('0032')
    await field('endsOn').fill('2028-03-13')
    await field('email').fill('teacher@example.org')
    assert.equal(await page.locator('[aria-invalid=true]').count(), 0)
    await save.click()
    assert.equal(await page.getByRole('status').textContent(), '保存しました')
    assert.equal(await field('capacity').inputValue(), '32')
    assert.match(await page.locator('article footer').textContent(), /32/)
    await field('title').fill('🐾'.repeat(61))
    assert.match(await field('title-error').textContent(), /60/)
    await noOverflow()
    await page.getByRole('button', { name: '元に戻す' }).click()
    assert.equal(await field('title').inputValue(), 'Woodblock Printing')
    assert.equal(await field('capacity').inputValue(), '32')
    assert(await save.isDisabled())
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log(`React editor passed on ${name} at 1280, 390 and 320 CSS pixels.`)
  // The shared runners use paths relative to the workspace root.
  process.chdir(resolve('../../..'))
  const { checkBrowserSchema } = await import('../../../tests/browser.mjs')
  await checkBrowserSchema(browser, name)
} finally {
  await browser.close()
}
