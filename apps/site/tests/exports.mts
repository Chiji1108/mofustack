import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { base, launch, openPage } from './browser.mts'

// npm run test:exports generates the references from the guide with the actual CLI.
const dir = '.build/examples'
const browser = await launch()
try {
  const tab = await browser.newPage({ viewport: { width: 1440, height: 975 }, acceptDownloads: true })
  const issues: string[] = []
  tab.on('pageerror', (e) => issues.push(e.message))
  tab.on('request', (req) => {
    const url = new URL(req.url())
    if (url.protocol !== 'data:' && url.origin !== base) issues.push('Unexpected request to ' + url.origin)
  })
  const download = async (selector: string, filename: string, reference = join('generated', filename)) => {
    const button = tab.locator(selector + ' button[title*="' + filename + '"]')
    const [file] = await Promise.all([tab.waitForEvent('download'), button.click()])
    assert.equal(file.suggestedFilename(), filename)
    const bytes = readFileSync(await file.path())
    assert(bytes.equals(readFileSync(join(dir, reference))), filename + ' differs from ' + reference)
    console.log(filename, bytes.length, 'bytes match')
  }
  await openPage(tab, '/ja/playground?example=event&view=swift')
  await tab.locator('.output-column[aria-busy=false] .cm-editor').waitFor()
  await download('.source-column', 'mofu.schema.ts', 'mofu.schema.ts')
  const outputs = [
    'inferred.ts',
    'Models.swift',
    'Models.kt',
    'models.rs',
    'Event.schema.json',
    'schema.ir.json',
  ]
  for (const [index, filename] of outputs.entries()) {
    await tab
      .locator('.output-views button')
      .nth(index + 1)
      .click()
    await download('.file-tools', filename, filename === 'inferred.ts' ? 'inferred-event.ts' : undefined)
    if (filename === 'models.rs') {
      await tab.locator('.file-tools select').selectOption('cargo')
      await download('.file-tools', 'Cargo.toml')
    }
  }
  assert.deepEqual(issues, [])
  await tab.close()
  const view = await browser.newPage({ javaScriptEnabled: false })
  for (const path of [
    '/',
    '/ja',
    '/docs',
    '/ja/docs',
    '/docs/start',
    '/ja/docs/start',
    '/docs/types',
    '/ja/docs/types',
  ]) {
    const res = await view.goto(base + path, { waitUntil: 'domcontentloaded' })
    assert.equal(res?.status(), 200, path)
    assert.equal(await view.locator('h1').count(), 1, path)
    assert.equal(await view.locator('html').getAttribute('lang'), path.startsWith('/ja') ? 'ja' : 'en', path)
    if (path.endsWith('/types'))
      assert((await view.locator('.article').textContent())?.includes('Vec<u8>'), path)
  }
  console.log(
    'Home, introduction, getting started and type mappings are readable without JavaScript in both languages.',
  )
} finally {
  await browser.close()
}
