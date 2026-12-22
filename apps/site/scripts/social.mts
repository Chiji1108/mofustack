import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { locales } from '../src/locale.ts'
import { origin } from '../src/pages.ts'

// Render the production hero with its real fonts, artwork, and layout. No network or hydration.
const browser = await chromium.launch(
  process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' },
)
try {
  for (const lang of locales) {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      colorScheme: 'light',
    })
    const ja = lang === 'ja'
    const local = 'http://localhost.invalid'
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== local) return route.abort()
      if (url.pathname === '/') {
        const body = readFileSync('dist/client/' + (ja ? 'ja' : 'index') + '.html', 'utf8')
          .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<link rel="modulepreload"[^>]*>/g, '')
        return route.fulfill({ status: 200, body, contentType: 'text/html;charset=UTF-8' })
      }
      if (!/^\/(assets|brand)\/[a-z0-9_./-]+$/i.test(url.pathname)) return route.abort()
      return route.fulfill({ path: 'dist/client' + url.pathname })
    })
    await page.goto(local)
    await page.addStyleTag({
      content: `
      .mast,.actions,.preview-tag,.intro-copy>p,.intro-art>.wrap:not(.intro),footer,#main>.section { display:none }
      .intro-art { background:linear-gradient(152deg,#fff,#f2f2ff) }
      .intro-art::before { background:radial-gradient(ellipse 440px 310px at 76% 51%,#dbd4ffc4,transparent),radial-gradient(ellipse 400px 180px at 88% 56%,#e3e5ff,transparent) }
      .intro { width:1060px;height:630px; padding:0; grid-template-columns:52% 46% }
      .intro h1 { font-size:73px; line-height:1.13; margin:43px 0; letter-spacing:-.054em }
      .intro h1:lang(ja) { font-size:61px; line-height:1.36 }
      .intro .brand { font-size:33px;gap:12px }
      .intro .brand img { width:54px; height:54px }
      .scene { margin-left:0; width:109% }
      .intro-copy small { color:#525574; font:520 23px GeistMono }
      .intro-copy { padding:0 }
      * { animation:none!important }
    `,
    })
    await page.evaluate((site) => {
      const brand = document.querySelector('.brand')!
      const where = document.createElement('small')
      where.textContent = site
      const copy = document.querySelector('.intro-copy')!
      copy.prepend(brand)
      copy.append(where)
    }, new URL(origin).hostname)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((img) => img.decode()))
    })
    const png = await page.screenshot({ animations: 'disabled' })
    const out = ja ? 'og-ja.png' : 'og.png'
    writeFileSync('public/' + out, await sharp(png).resize(1200, 630).png({ compressionLevel: 9 }).toBuffer())
    console.log('Rendered ' + out)
    await page.close()
  }
} finally {
  await browser.close()
}
