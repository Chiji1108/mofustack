import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { emojiData } from '@mofustack/schema/ir'
import { binary64Matrix } from './values/binary64.ts'
import { conversionMatrix } from './values/conversions.ts'
import { formatMatrix, profileMatrix, suites, valueMatrix } from './vectors.ts'

// The application and the test bundle are independent. In particular, importing the test fixtures
// here must never put the emoji data or the whole contract into the production React editor.
export async function checkBrowserSchema(browser, engine) {
  const editor = readFileSync('examples/workshop/web/dist/editor.js', 'utf8')
  assert(!editor.includes(emojiData.slice(0, 70)))
  const result = await build({
    stdin: {
      contents: `import * as models from './tests/fixtures/mofu.schema.ts'
        import { json } from '@mofustack/schema'
        import { convert } from './tests/values/conversions.ts'

        export function check(model, wires) {
          if (model === 'Conversions') return JSON.stringify(wires.map(convert))
          const schema = model === 'StoredJournal' ? models.Journal.output : models[model]
          const adapter = json(schema.model ?? schema)
          const validator = (schema.model ? schema : adapter.decoder)['~standard'].validate
          return JSON.stringify(wires.map(wire => {
            const result = validator(JSON.parse(wire))
            return result.issues ? { issues: result.issues.map(({ message, ...issue }) => issue) }
              : { value: adapter.encode(result.value) }
          }))
        }`,
      resolveDir: process.cwd(),
    },
    globalName: 'mofuSuite', format: 'iife', write: false, bundle: true, minify: true, target: 'es2022',
  })
  const page = await browser.newPage()
  let checked = 0
  try {
    await page.addScriptTag({ content: result.outputFiles[0].text })
    for (const { model, cases } of [...suites, { model: 'Profile', cases: profileMatrix() },
        { model: 'Formats', cases: formatMatrix() }, { model: 'ExactValues', cases: valueMatrix() },
        { model: 'Conversions', cases: conversionMatrix() }, { model: 'ReceiptPatch', cases: binary64Matrix() }]) {
      const observed = JSON.parse(await page.evaluate(
        ([type, data]) => globalThis.mofuSuite.check(type, data),
        [model, cases.map(c => c.wire)],
      ))
      assert.equal(observed.length, cases.length)
      cases.forEach((c, i) => assert.deepEqual(observed[i], c.expected, engine + ' / ' + model + ' / ' + c.id))
      checked += cases.length
    }
  } finally {
    await page.close()
  }
  console.log(engine, browser.version(), 'passed', checked, 'schema cases. React bundle excluded the emoji table.')
}
