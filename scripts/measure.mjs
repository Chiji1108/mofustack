import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { Event, EventForm, Workshop } from '../examples/workshop/mofu.forms.ts'
import { Profile } from '../examples/profile/mofu.schema.ts'
import { Receipt } from '../examples/receipt/mofu.schema.ts'
import { emoji, json } from '@mofustack/schema'
import { emojiCases } from '../tests/unicode/cases.ts'

const read = path => readFileSync(path, 'utf8')
const source = read('examples/profile/mofu.schema.ts')
const tsc = 'node_modules/.bin/tsc'
const dir = '.build/comparison'
mkdirSync(dir, { recursive: true })
console.log(process.version, execFileSync(tsc, ['--version'], { encoding: 'utf8' }).trim())
const files = readdirSync('packages/schema/dist').filter(file => file.endsWith('.js') && file !== 'ir.js').sort()
const esm = Buffer.from(files.map(file => read('packages/schema/dist/' + file)).join(''))
console.log(`Core ESM, excluding the IR reader: ${esm.length} bytes raw, ${gzipSync(esm, { level: 9 }).length} bytes gzipped`)

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

const input = { name: 'Mofu 🐾', age: 42, bio: null }
function benchmark(fn, expected) {
  const samples = []
  const count = 100_000
  for (let i = 0; i < 8; i++) {
    let successes = 0
    const start = performance.now()
    for (let j = 0; j < count; j++) if (fn()) successes++
    const elapsed = performance.now() - start
    assert.equal(successes, expected ? count : 0)
    if (i) samples.push(elapsed * 1e6 / count)
  }
  return Math.round(median(samples))
}

const validate = Profile['~standard'].validate
const bad = { name: '', age: 151 }
console.log('Mofu Standard Schema, median ns per call (7 batches of 100,000)')
console.table({
  valid: benchmark(() => !validate(input).issues, true),
  threeIssues: benchmark(() => !validate(bad).issues, false),
})

const workshop = JSON.parse(read('tests/workshop-vectors.json')).Workshop[1].input
const draft = EventForm.from(Event.parse(JSON.parse(read('tests/workshop-vectors.json')).Event[0].input))
const invalidDraft = { ...draft, capacity: '-', email: 'x', startsOn: '2030-01-01' }
const seat = EventForm.fields.capacity
const family = emoji()
const editing = EventForm.edit(EventForm.parse(draft))
const wire = json(Receipt)
const raw = JSON.parse(read('tests/values/vectors.json')).Receipt[0].input
const receipt = wire.decode(raw)
const body = wire.stringify(receipt)
console.log('Direct checks, same batches and units')
console.table({
  seat: benchmark(() => !seat.validate('12').length, true),
  editor: benchmark(() => !EventForm.validate(draft).length, true),
  editorErrors: benchmark(() => !EventForm.validate(invalidDraft).length, false),
  workshop: benchmark(() => !Workshop.validate(workshop).length, true),
  updateAndReview: benchmark(() => !editing.set('capacity', '0032').field('capacity').issues.length, true),
  familyEmoji: benchmark(() => !family.validate('👨‍👩‍👧‍👦').length, true),
  twoEmoji: benchmark(() => !family.validate('🐾🐾').length, false),
  receiptModel: benchmark(() => !Receipt.validate(receipt).length, true),
  receiptParse: benchmark(() => wire.parse(body).sequence === receipt.sequence, true),
  receiptWrite: benchmark(() => wire.stringify(receipt) === body, true),
})

const examples = { mofu: source }
let bundle
if (process.argv.includes('--compare')) {
  writeFileSync(dir + '/typebox-adapter.mjs', "import { Value } from 'typebox/value'\nexport const check = (s, x) => Value.Check(s, x)\n")
  writeFileSync(dir + '/esbuild.mjs', "export { buildSync } from 'esbuild'\n")
  bundle = (await import('../' + dir + '/esbuild.mjs')).buildSync
  // Compare acceptance policies. These libraries have different objectives for their emoji APIs.
  writeFileSync(dir + '/emoji.mjs', `import { z } from 'zod'
import * as v from 'valibot'
const icon = z.emoji(), icons = v.pipe(v.string(), v.emoji())
export const zod = s => icon.safeParse(s).success
export const valibot = s => v.safeParse(icons, s).success
`)
  const { zod, valibot } = await import('../' + dir + '/emoji.mjs')
  const loose = emoji({ allowUnqualified: true })
  const icons = {
    strict: s => !family.validate(s).length,
    allowUnqualified: s => !loose.validate(s).length,
    zod, valibot,
  }
  const statuses = ['fully-qualified', 'minimally-qualified', 'unqualified', 'component']
  const rows = emojiCases.Reaction
  console.log('Accepted sequences from emoji-test.txt and selected literals')
  console.table(Object.fromEntries(Object.entries(icons).map(([name, accepts]) => [name, Object.fromEntries([
    ...statuses.map(s => [s, rows.filter(r => r.id.split(';')[1]?.trimStart().startsWith(s) && accepts(r.input.icon)).length]),
    ...['❤️', '❤', '🏻', '🦰', '1️⃣', '🐾🐾'].map(t => [t, accepts(t)]),
  ])])))
  examples.zod = `import { z } from 'zod'
export const Profile = z.strictObject({
  name: z.string().min(1).max(50),
  age: z.int().min(0).max(150).optional(),
  bio: z.string().max(500).nullable(),
})
export type Profile = z.infer<typeof Profile>`
  examples['zod-exact'] = examples.zod.replace('.optional()', '.exactOptional()')
  examples.typebox = `import { Type } from 'typebox'
export const Profile = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 50 }),
  age: Type.Optional(Type.Integer({ minimum: 0, maximum: 150 })),
  bio: Type.Union([Type.String({ maxLength: 500 }), Type.Null()]),
}, { additionalProperties: false })
export type Profile = Type.Static<typeof Profile>`
  examples.valibot = `import * as v from 'valibot'
export const Profile = v.strictObject({
  name: v.pipe(v.string(), v.minCodePoints(1), v.maxCodePoints(50)),
  age: v.exactOptional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(150))),
  bio: v.nullable(v.pipe(v.string(), v.maxCodePoints(500))),
})
export type Profile = v.InferOutput<typeof Profile>`
  examples.arktype = `import { type } from 'arktype'
export const Profile = type({
  '+': 'reject',
  name: '1 <= string <= 50',
  'age?': '0 <= number.integer <= 150',
  bio: 'string <= 500 | null',
})
export type Profile = typeof Profile.infer`
  examples['arktype-points'] = examples.arktype
    .replace("'1 <= string <= 50'", "type('string').narrow(s => s.length > 0 && [...s].length <= 50)")
    .replace("'string <= 500 | null'", "type('string').narrow(s => [...s].length <= 500).or('null')")
  examples.effect = `import * as S from 'effect/Schema'
export const Profile = S.toStandardSchemaV1(S.Struct({
  name: S.String.check(S.isBetweenCodePoints(1, 50)),
  age: S.optionalKey(S.Int.check(S.isBetween({ minimum: 0, maximum: 150 }))),
  bio: S.NullOr(S.String.check(S.isMaxCodePoints(500))),
}), { parseOptions: { onExcessProperty: 'error' } })
export type Profile = typeof Profile.Type`
}

const compiler = ['--ignoreConfig', '--noEmit', '--target', 'ES2023', '--module', 'NodeNext',
  '--lib', 'ES2023,DOM', '--strict', '--exactOptionalPropertyTypes', '--extendedDiagnostics']
function typeCost(file) {
  const runs = Array.from({ length: 5 }, () => execFileSync(tsc, [...compiler, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }))
  const readMetric = re => median(runs.map(run => Number(run.match(re)[1])))
  return {
    checkMs: Math.round(1000 * readMetric(/Check time:\s+([.\d]+)s/)),
    instantiations: readMetric(/Instantiations:\s+(\d+)/),
  }
}

// Distinct field names and branded IDs exercise inference, projections, forms and patches together.
const scale = `import { form } from '@mofustack/forms'
import { date, email, integer, object, text, uuid, type Infer, type Input } from '@mofustack/schema'
` + Array.from({ length: 100 }, (_, i) => `
export const Item${i} = object({
  id: uuid().brand('Item${i}Id'),
  name${i}: text().min(1).max(60),
  email: email(),
  capacity: integer().min(1).max(200),
  startsOn: date(),
  endsOn: date(),
}).compare('endsOn', '>=', 'startsOn')
export const Editor${i} = form(Item${i})
export const Patch${i} = Item${i}.omit('id').partial()
export function save${i}(raw: Input<typeof Editor${i}>, changes: Input<typeof Patch${i}>): Infer<typeof Item${i}> {
  return Patch${i}.applyTo(Editor${i}.parse(raw), changes)
}
`).join('')
const stress = dir + '/scale.mts'
writeFileSync(stress, scale)
console.log('100 distinct models + 100 editors + 100 patches + typed save functions', typeCost(stress))

const vectors = JSON.parse(read('tests/vectors.json')).Profile
console.log('Profile cases:', vectors.length)
const results = []
for (const [name, declaration] of Object.entries(examples)) {
  const file = `${dir}/${name}.mts`
  writeFileSync(file, declaration.trim() + "\nconst profile: Profile = { name: 'Mofu', bio: null }\n")
  const { Profile: schema } = await import('../' + file)
  const check = name === 'typebox'
    ? (await import(`../${dir}/typebox-adapter.mjs`)).check
    : (schema, value) => {
      const result = schema['~standard'].validate(value)
      assert(!(result instanceof Promise), 'These profiles must be synchronous.')
      return !result.issues
    }
  const differences = []
  for (const vector of vectors) {
    const value = vector.wire ? JSON.parse(vector.wire) : vector.input
    if (check(schema, value) !== !vector.issues) differences.push(vector.id)
  }
  if (differences.length) console.log(name, 'different outcomes', differences)
  if (name === 'mofu') assert.deepEqual(differences, [])
  let gzip
  if (bundle) {
    const entry = name === 'typebox'
      ? "import { Value } from 'typebox/value'; export const check = (input) => Value.Check(Profile, input)"
      : "export const check = Profile['~standard'].validate"
    const result = bundle({
      stdin: { contents: declaration + '\n' + entry, loader: 'ts', resolveDir: dir },
      write: false, bundle: true, minify: true, format: 'esm', target: 'es2023', platform: 'browser', legalComments: 'none',
    })
    gzip = gzipSync(result.outputFiles[0].contents, { level: 9 }).length
  }
  const expression = declaration.split('export const Profile = ')[1].split('export type')[0]
  results.push({
    name, mismatches: differences.length, ...(gzip && { gzip }), chars: expression.replace(/\s/g, '').length,
    ...typeCost(file),
    acceptsExplicitUndefined: check(schema, { ...input, age: undefined }),
  })
}
console.table(results)
