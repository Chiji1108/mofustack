import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { base, launch, engine, openPage, checkWidth } from './browser.mts'
import { samples } from '../src/play/catalog.ts'
import { run } from '../src/play/engine.ts'
import { declarations } from '../src/play/declarations.ts'
import templates from '../src/generated/templates.json' with { type: 'json' }

const browser = await launch()
const errors: string[] = []
const selected = process.env.ONLY?.split(',') ?? ['desktop', 'mobile']
const slow = process.env.BASE?.startsWith('https:') ?? false
console.log('Testing', engine, 'on', base)
try {
  for (const layout of selected) {
    const mobile = layout === 'mobile'
    const ctx = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 925 },
      locale: mobile ? 'ja-JP' : 'en-US',
      colorScheme: mobile ? 'dark' : 'light',
      reducedMotion: 'reduce',
      hasTouch: mobile,
      isMobile: mobile && engine !== 'firefox',
      acceptDownloads: true,
    })
    const clipboard = engine === 'chrome' && !mobile
    if (clipboard) await ctx.grantPermissions(['clipboard-write', 'clipboard-read'], { origin: base })
    const p = await ctx.newPage()
    p.setDefaultTimeout(slow ? 27000 : 12500)
    const loc = (selector: string) => p.locator(selector)
    const click = (selector: string) => loc(selector).click()
    const text = async (selector: string, needle: string) =>
      loc(selector).filter({ hasText: needle }).first().waitFor()
    const workers: string[] = []
    const requests: string[] = []
    let stage = 'boot'
    const problem = (s: string) => {
      errors.push([layout, stage, p.url(), s].join(' '))
      console.error('Browser error', errors.at(-1)?.slice(0, 350))
    }
    p.on('pageerror', (error) => problem(error.message))
    p.on('console', (msg) => {
      if (msg.type() === 'error' || /hydration|failed to load|content.security.policy/i.test(msg.text()))
        problem(msg.text())
    })
    p.on('response', (r) => {
      if (r.status() >= 400) problem(r.status() + ' ' + r.url())
    })
    p.on('worker', (w) => workers.push(w.url()))
    p.on('request', (r) => {
      const u = new URL(r.url())
      if (u.protocol === 'blob:' || u.protocol === 'data:') return
      if (u.origin !== base || r.method() !== 'GET') problem(r.method() + ' ' + u.href)
      requests.push(u.pathname)
    })
    const ready = async () => {
      await p.waitForLoadState('networkidle')
      await checkWidth(p)
    }
    const open = async (path: string) => {
      await openPage(p, path)
      await ready()
    }
    const follow = async (selector: string, path: string) => {
      const target = loc(selector).first()
      await Promise.all([p.waitForURL(base + path), target.click()])
      await ready()
    }
    const edit = async (selector: string, source: string) => {
      const content = loc(selector + ' .cm-content')
      await content.click()
      await p.keyboard.press('ControlOrMeta+a')
      await p.keyboard.insertText(source)
    }
    const copy = async (selector: string, includes: string) => {
      if (!clipboard) return
      const target = loc(selector).first()
      await target.click()
      await p.waitForFunction(
        (sel) => document.querySelector(sel)?.getAttribute('data-phase') === 'done',
        selector,
      )
      const body = await p.evaluate(() => navigator.clipboard.readText())
      assert(body.includes(includes), body.slice(0, 110))
    }
    try {
      stage = 'home'
      await open(mobile ? '/ja' : '/')
      const home = mobile ? '/ja' : ''
      assert.equal(await loc('html').getAttribute('lang'), mobile ? 'ja' : 'en')
      assert.equal(await loc('html').getAttribute('data-theme'), mobile ? 'dark' : 'light')
      assert.equal(await loc('h1').count(), 1)
      assert(await loc('.mascot').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      await click('.toggle-theme')
      const changeTo = mobile ? 'light' : 'dark'
      assert.equal(await loc('html').getAttribute('data-theme'), changeTo)
      await p.reload()
      await ready()
      assert.equal(await loc('html').getAttribute('data-theme'), changeTo)
      await click('.toggle-theme')
      if (mobile) {
        await click('.mobile-trigger')
        assert.equal(await loc('.mobile-links a').count(), 8)
        await p.keyboard.press('Escape')
        await loc('.mobile-links').waitFor({ state: 'detached' })
      } else {
        await click('.primary-nav .trigger')
        assert.equal(await loc('.products-pop .product-links a').count(), 4)
        await p.keyboard.press('Escape')
        await loc('.products-pop').waitFor({ state: 'detached' })
      }
      await copy('.pane:first-child .copy', 'const Profile = object(')
      await click('.destination .switches button:nth-child(2)')
      await text('.destination', 'data class Profile')
      await copy('.destination .copy', 'val birthday: String?')
      if (clipboard)
        assert((await p.evaluate(() => navigator.clipboard.readText())).includes('object MofuRules'))
      await loc('.destination .switches button:nth-child(2)').press('ArrowRight')
      await text('.destination', 'pub struct Profile')
      await click('.destination .switches button:last-child')
      await loc('.mini-form input').nth(1).fill('🐾🐾')
      await loc('.mini-form .invalid').waitFor()
      await loc('.mini-form input').nth(1).fill('👍🏻')
      await click('.mini-form button[type="submit"]')
      await text('.mini-form .valid', mobile ? '保存しました' : 'Saved locally')
      await click('.destination .switches button:first-child')
      await click('.destination .switches button:last-child')
      assert.equal(await loc('.mini-form input').nth(1).inputValue(), '👍🏻')
      await click('.locale')
      const other = mobile ? 'en' : 'ja'
      await follow('.locale-pop a[lang=' + other + ']', mobile ? '/' : '/ja')
      assert.equal(await loc('html').getAttribute('lang'), other)
      await click('.locale')
      await follow('.locale-pop a[lang=' + (mobile ? 'ja' : 'en') + ']', mobile ? '/ja' : '/')
      await follow('.intro .button.primary', home + '/docs/start')
      console.log(
        layout,
        'home, theme, native previews, input validation, keyboard controls and locale switch passed',
      )
      stage = 'docs'
      await copy('.page-copy', mobile ? '# はじめる' : '# Get started')
      await copy('.doc-code .copy', 'const Profile = object')
      if (mobile) {
        await click('.docs-mobile>button:first-child')
        await loc('.doc-dropdown .docs-menu').waitFor()
        await p.keyboard.press('Escape')
        await click('.docs-mobile>button:nth-child(2)')
        await click('.doc-dropdown a[href="#local"]')
      } else await click('.desk-toc a[href="#local"]')
      await p.waitForURL(base + home + '/docs/start#local')
      await click('.locale')
      await follow('.locale-pop a[lang=' + other + ']', (mobile ? '' : '/ja') + '/docs/start#local')
      await click('.locale')
      await follow('.locale-pop a[lang=' + (mobile ? 'ja' : 'en') + ']', home + '/docs/start#local')
      await (mobile ? click('.find') : p.keyboard.press('Control+k'))
      await loc('.search-modal input').fill('toSafeNumber')
      await loc('#result-0').waitFor()
      assert((await loc('#result-0').getAttribute('href'))?.includes('/docs/'))
      await p.keyboard.press('Escape')
      await loc('.search-modal').waitFor({ state: 'detached' })
      await click('.find')
      await loc('.search-modal input').fill(mobile ? '絵文字' : 'emoji')
      await loc('#result-1').waitFor()
      await p.keyboard.press('ArrowDown')
      await loc('#result-1[aria-selected=true]').waitFor()
      await p.keyboard.press('ArrowUp')
      const first = await loc('#result-0').getAttribute('href')
      assert(first?.includes(home + '/docs/text'), first ?? 'No matching result')
      await Promise.all([p.waitForURL(base + first), p.keyboard.press('Enter')])
      await ready()
      await open(home + '/docs/types')
      await click('.type-views button:last-child')
      await text('.prose td code', 'Vec<u8>')
      const table = loc('.article table').first()
      assert.deepEqual(await table.locator('th:visible').allTextContents(), ['Mofu', 'Rust', 'JSON'])
      for (const target of [1, 2, 3, 4]) {
        await loc('.type-views button').nth(target).click()
        assert(
          await table.evaluate((node) => node.scrollWidth <= node.parentElement!.clientWidth + 1),
          'Selected language should fit',
        )
      }
      await click('.type-views button:first-child')
      assert.equal(await table.locator('th:visible').count(), 6)
      await open(home + '/docs/generate#try')
      await click('.doc-code .switches button:nth-child(2)')
      await text('.doc-code', 'val saved = typing')
      await click('.doc-code .switches button:nth-child(3)')
      await text('.doc-code', 'let mut draft')
      await copy('.doc-code:has(.switches) .copy', 'use mofu_models')
      const md = await p.request.get(base + home + '/docs/generate.md')
      assert(md.ok() && md.headers()['content-type']?.includes('text/markdown'))
      assert((await md.text()).includes('let mut draft'))
      assert(
        !workers.length && !requests.some((u) => u.includes('worker-') || u.includes('/editor-')),
        'Playground loaded on a reading page',
      )
      console.log(
        layout,
        'search, docs navigation, Markdown and language tabs passed. No Playground scripts loaded.',
      )
      stage = 'schema and forms'
      await open(home + '/schema')
      await loc('.quick-choices button').filter({ hasText: '1.005' }).click()
      await text('.live-bottom', 'decimal.scale')
      await click('.live-window .switches button:nth-child(2)')
      await loc('.quick-choices button').filter({ hasText: '🐾🐾' }).click()
      await text('.live-bottom', 'format.emoji')
      await open(home + '/forms')
      await loc('.quick-choices button').filter({ hasText: '32' }).click()
      await text('.quick-fields', '["tickets"]')
      await click('.live-bottom .primary')
      await text('.quick-fields div:nth-child(2)', '32')
      await open(home + '/benchmarks')
      await click('.plot .switches button:nth-child(2)')
      await text('.plot tbody tr:first-child .amount-col', '37')
      await open(home + '/examples')
      await follow('.example:first-child', home + '/playground?example=profile&view=validate')
      stage = 'validation'
      await loc('.validation-pane .valid').waitFor()
      await text('.result-data', '"avatar": "🐾"')
      await edit('.json-column', '{"avatar":"🐾🐾","birthday":null}')
      await text('.validation-pane', 'format.emoji')
      await text('.validation-pane', '["avatar"]')
      await text('.validation-pane', 'not_nullable')
      await text('.validation-pane', 'required')
      await edit('.json-column', '{"name":"Test","birthday":"2027-02-29"}')
      await text('.validation-pane', 'format.date')
      await edit('.json-column', '{"name":"Test","birthday":"2028-02-29"}')
      await loc('.validation-pane .valid').waitFor()
      await loc('.sample-pick select').selectOption('invoice')
      await text('.validation-pane', '18446744073709551615n')
      await text('.validation-pane', '9007199254740993.50')
      await text('.validation-pane', '2028-02-29T23:00:00.123456789Z')
      assert(!workers.some((w) => w.includes('types.worker')), 'Compiler loaded before Types')
      console.log(layout, 'product demos, benchmarks, examples, validation, issue paths and precision passed')
      stage = 'types and generation'
      const output = async (index: number, needle: string) => {
        await click('.output-views button:nth-child(' + index + ')')
        await text('.output-column[aria-busy="false"] .cm-content', needle)
      }
      await output(2, 'amount: Decimal<24, 2>')
      await text('.output-column', 'id: bigint')
      await output(3, 'public struct Invoice')
      await output(4, 'InvoiceCurrency')
      await output(5, 'InvoiceCurrency')
      await loc('.file-tools select').selectOption('cargo')
      await text('.output-column', 'mofu-models')
      await output(6, '"$schema"')
      await output(7, '"version": 3')
      await loc('.sample-pick select').selectOption('profile')
      await output(3, 'public struct Profile')
      await click('.file-tools .icon-btn:first-child')
      await loc('.output-column .cm-lineWrapping').waitFor()
      await copy('.file-tools .copy', 'public var birthday: String?')
      if (!mobile) {
        const [download] = await Promise.all([
          p.waitForEvent('download'),
          click('.file-tools button[title*="Models.swift"]'),
        ])
        assert.equal(download.suggestedFilename(), 'Models.swift')
        const code = readFileSync(await download.path(), 'utf8')
        const local = run(
          {
            source: samples.profile.source,
            model: '',
            view: 'swift',
            lang: 'en',
            input: '{}',
            codecs: false,
            order: false,
          },
          (f) => (templates as Record<string, string>)[f]!,
        )
        assert(local.type === 'file')
        assert.equal(code, local.text)
      }
      await click('.gen-options label:first-child input')
      await text('.output-column .cm-content', 'Codable')
      await click('.gen-options label:nth-child(2) input')
      await loc('.output-column[aria-busy=false] .cm-editor').waitFor()
      const rocket = 'const Rocket = object({ fuel: integer().min(1) })\ntype Rocket = Infer<typeof Rocket>'
      await edit('.source-column', rocket)
      await text('.output-column', 'struct Rocket')
      const locale = async (language: string) => {
        await click('.locale')
        await click('.locale-pop a[lang=' + language + ']')
        await loc('html[lang=' + language + ']').waitFor()
        assert.equal(new URL(p.url()).pathname, (language === 'ja' ? '/ja' : '') + '/playground')
        assert(!p.url().includes('Rocket'))
      }
      await locale(other)
      await text('.source-column', 'Rocket')
      await text('.output-column', 'struct Rocket')
      if (!mobile) {
        const [file] = await Promise.all([
          p.waitForEvent('download'),
          click('.source-column button[title*="mofu.schema.ts"]'),
        ])
        assert.equal(file.suggestedFilename(), 'mofu.schema.ts')
        assert.equal(readFileSync(await file.path(), 'utf8'), declarations(rocket).moduleText)
      }
      await locale(mobile ? 'ja' : 'en')
      await text('.source-column', 'Rocket')
      await text('.output-column', 'struct Rocket')
      await edit('.source-column', 'const Rocket = unknownBuilder()')
      await loc('.source-column .problem').waitFor()
      await click('.lab-tools button.reset')
      await text('.output-column', 'struct Profile')
      await checkWidth(p)
      console.log(
        layout,
        'TypeScript, Swift, Kotlin, Rust, JSON Schema, IR, editor updates, options and reset passed',
      )
      stage = 'forms'
      await click('.lab-tabs button:nth-child(2)')
      const count = loc('#field-count')
      await count.fill('0012')
      await loc('.state-view tbody tr:nth-child(2) .signals span:first-child[data-on=true]').waitFor()
      await count.blur()
      await loc('.state-view tbody tr:nth-child(2) .signals span:nth-child(2)[data-on=true]').waitFor()
      assert.equal(await loc('.state-view pre').textContent(), '{}')
      await locale(other)
      assert.equal(await count.inputValue(), '0012')
      await locale(mobile ? 'ja' : 'en')
      assert.equal(await count.inputValue(), '0012')
      await count.fill('51')
      await click('.ticket-part [type=submit]')
      await text('#issue-count', 'integer.maximum')
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'field-count')
      await count.fill('32')
      await text('.state-view pre', '"count": 32')
      await click('.ticket-part [type=submit]')
      await text('.baseline', '"count":32')
      await count.fill('-')
      await click('.ticket-part .secondary')
      assert.equal(await count.inputValue(), '32')
      await checkWidth(p)
      stage = 'values'
      await click('.lab-tabs button:nth-child(3)')
      await loc('.value-fields input').first().fill('1.005')
      await text('.value-output', 'decimal.scale')
      await click('.calculation button:nth-child(1)')
      await text('.calculation>code', '1.00')
      await click('.calculation button:nth-child(2)')
      await text('.calculation>code', '1.01')
      await click('.values>.switches button:nth-child(2)')
      await text('.value-output', '18446744073709551615n')
      await text('.value-output', 'RangeError')
      await click('.values>.switches button:nth-child(3)')
      await text('.value-output', '123456789Z')
      await click('.value-output input[type=checkbox]')
      await text('.value-output', '00.123Z')
      await click('.values>.switches button:nth-child(4)')
      for (const emoji of ['🐾', '🇯🇵', '👍🏻', '👨‍👩‍👧‍👦', '1️⃣', '❤️']) {
        await loc('.value-fields input').first().fill(emoji)
        await loc('.value-output .valid').waitFor()
      }
      for (const input of ['🐾🐾', '🏻', 'Mofu', '❤']) {
        await loc('.value-fields input').first().fill(input)
        await text('.value-output', 'format.emoji')
      }
      await click('.value-fields input[type=checkbox]')
      await loc('.value-output .valid').waitFor()
      await click('.values>.switches button:nth-child(5)')
      await text('.value-output dl', 'true')
      await loc('.value-fields select').selectOption('text')
      await text('.value-output dl', 'false')
      await checkWidth(p)
      await click('.lab-tabs button:first-child')
      await text('.output-column', 'struct Profile')
      console.log(layout, 'form state, commit/reset, rounding, integers, instants, emoji and equality passed')
      assert.equal(errors.length, 0, errors.join('\n').slice(0, 900))
    } catch (e) {
      console.error('Failure at', layout, stage, p.url())
      await p.screenshot({ path: 'test-results/' + engine + '-' + layout + '.png', fullPage: true })
      throw e
    } finally {
      await ctx.close()
    }
  }
} finally {
  await browser.close()
}
console.log('Passed ' + engine + ' user journeys at ' + base + ' with no external requests or browser errors.')
