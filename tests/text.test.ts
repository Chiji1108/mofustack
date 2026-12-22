import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildSync } from 'esbuild'
import {
  base64, bytes, json, compareValues, DefinitionError, emoji, emojiVersion, formatIssue, hostname, normalizeText, object,
  sameValue, slug, text, ulid, uuid,
} from '@mofustack/schema'
import { emojiData, parseIR, toIR } from '@mofustack/schema/ir'
import { Avatar, Channel, Reaction } from '../examples/reactions/mofu.schema.ts'
import { emojiCases } from './unicode/cases.ts'
import source from './unicode/source.json' with { type: 'json' }

test('emoji matches the whole Unicode fixture under both policies and never changes the spelling', () => {
  assert.equal(emojiVersion, source.version)
  const strict = emoji(), either = emoji({ allowUnqualified: true })
  for (const [schema, rows] of [[strict, emojiCases.Reaction], [either, emojiCases.Avatar]] as const) {
    for (const row of rows) {
      if (!('icon' in row.input)) continue
      const input = row.input.icon
      const result = schema['~standard'].validate(input)
      if ('issues' in row) assert.equal(result.issues?.[0]?.code, row.issues[0]?.code, row.id)
      else assert.deepEqual(result, { value: input }, row.id)
    }
  }
  assert(!sameValue(either, '❤', '❤️'))
  assert.equal(strict.validate('\ud83d')[0]?.code, 'text.unicode')
  assert.equal(either.validate('🐾'.repeat(10_000))[0]?.code, 'format.emoji')
  assert.throws(() => emoji({ allowUnqualified: 'yes' } as never), DefinitionError)
  assert.throws(() => emoji({ loose: true } as never), DefinitionError)
  assert.throws(() => emoji().default('❤'), DefinitionError)
})

test('IR pins emoji qualification and Unicode version, and validates literal checks and defaults', () => {
  const ir = toIR({ Avatar, Reaction, Channel })
  const raw = JSON.stringify(ir)
  assert.deepEqual(parseIR(JSON.parse(raw)), ir)
  assert(!raw.includes(emojiData.slice(0, 60)))
  assert.throws(() => parseIR(JSON.parse(raw.replace(emojiVersion, '99.0'))), /Unicode Emoji/)
  assert.throws(() => parseIR(JSON.parse(raw.replace('"allowUnqualified":true', '"allowUnqualified":0'))), /policy/)
  assert.throws(() => parseIR(JSON.parse(raw.replace('🐾', '🐾🐾'))), /invalid default/)
  assert.throws(() => parseIR(JSON.parse(raw.replace('"op":"trimmed"', '"op":"trim"'))), /Unsupported value/)
  assert.throws(() => parseIR(JSON.parse(raw.replace('"value":"@"', '"value":""'))), /nonempty/)
  assert.throws(() => text().includes(''), DefinitionError)
  assert.throws(() => text().endsWith('\udfff'), DefinitionError)
  assert.throws(() => ulid().includes('a').brand('ProjectId'), DefinitionError)
  assert.throws(() => uuid().startsWith('A').brand('LinkId'), DefinitionError)
  assert.throws(() => text().startsWith('a').default('b'), DefinitionError)
  const names = toIR({ Site: object({ server: hostname().endsWith('.com').default('example.com') }) })
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(names))), names)
  assert.throws(() => parseIR(JSON.parse(JSON.stringify(names).replace('example.com', 'a..com'))), /invalid default/)
  assert.throws(() => toIR({
    Sample: object({ a: text().startsWith('a').brand('Key'), b: text().startsWith('b').brand('Key') }),
  }), /Conflicting definitions/)
})

test('literal checks keep exact scalar sequences and expected strings, cleanup is explicit', () => {
  const path = text().trimmed().startsWith('🐾').endsWith('!').includes('$&')
  const [issue] = path.validate('🐾!')
  assert(issue)
  assert.equal(issue.expected, '$&')
  assert.equal(formatIssue(issue, 'ja'), '「$&」を含めてください。')
  assert.equal(formatIssue(issue, { 'text.includes': 'Missing {expected}' }), 'Missing $&')
  assert.equal(path.validate('🐾$&! ')[0]?.code, 'text.trimmed')
  assert.equal(path.parse(normalizeText('🐾$&! ', 'trim')), '🐾$&!')
  const raw = '\u0085 Aßİé🐾 \u3000'
  assert.equal(normalizeText(raw, 'trim', 'asciiLower'), 'aßİé🐾')
  assert.equal(normalizeText('bß', 'asciiUpper'), 'Bß')
  assert.equal(normalizeText('A', 'asciiLower', 'asciiUpper'), 'A')
  assert.equal(normalizeText('\ufeff\u200b', 'trim'), '\ufeff\u200b')
  assert.throws(() => normalizeText('a', 'unknown' as never), TypeError)
  assert.throws(() => slug().parse(' A '), /format.slug/)
  assert.equal(slug().parse(normalizeText(' A ', 'trim', 'asciiLower')), 'a')
  assert.equal(hostname().parse('Example.Org'), 'Example.Org')
  assert(sameValue(hostname(), 'Example.Org', 'example.org'))
  assert.equal(compareValues(ulid(), '01arz3ndektsv4rrffq69g5fav', '01ARZ3NDEKTSV4RRFFQ69G5FAV'), 0)
})

test('Base64 text and the binary codec agree including padding and unused bits', () => {
  const encoded = base64()
  const binary = json(bytes())
  for (const sample of ['', 'Zg==', 'Zm8=', 'Zm9v', '+/8=']) {
    assert.equal(encoded.parse(sample), sample)
    assert.equal(binary.encode(binary.decode(sample)), sample)
  }
  assert(!base64().nonempty().safeParse('').success)
  assert.equal(encoded.parse('AAAA'.repeat(40000)).length, 160000)
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/= -_') {
    for (const s of [`A${c}==`, `AA${c}=`, `AAA${c}`]) {
      const canonical = Buffer.from(s, 'base64').toString('base64') === s
      assert.equal(encoded.safeParse(s).success, canonical, s)
      assert.equal(binary.safeDecode(s).success, canonical, s)
    }
  }
})

test('ordinary browser bundles and native files omit the emoji table and unrelated dependencies', () => {
  for (const decl of ['text()', 'text().trimmed().includes("🐾")', 'int64()', 'emoji()']) {
    const result = buildSync({
      stdin: { contents: `import { object, text, int64, emoji } from '@mofustack/schema'
        export const Sample = object({ icon: ${decl} })`, resolveDir: process.cwd() },
      bundle: true, minify: true, metafile: true, write: false, format: 'esm', platform: 'browser', target: 'es2023',
    })
    const used = Object.keys(Object.values(result.metafile.outputs)[0]!.inputs)
    const enabled = decl === 'emoji()'
    assert.equal(used.some(k => k.endsWith('/emoji-data.js')), enabled)
    assert.equal(result.outputFiles[0]!.text.includes(emojiData.slice(0, 70)), enabled)
    assert(!used.some(k => /codec\.js|json-schema\.js|\/forms\/|react|sqlite|protobuf|cloudflare/.test(k)))
    assert.equal(used.some(k => k.endsWith('/values.js')), decl === 'int64()')
  }
  for (const example of ['profile', 'workshop', 'receipt']) {
    for (const file of ['Models.swift', 'Models.kt', 'models.rs']) {
      const body = readFileSync(`examples/${example}/generated/${file}`, 'utf8')
      assert.doesNotMatch(body, /Unicode Emoji|MOFU_EMOJI|MofuEmoji|format\.emoji|format\.ipv4|format\.hostname|format\.ulid/)
      if (example !== 'workshop') assert.doesNotMatch(body, /format\.email|format\.url/)
      if (example === 'profile') assert.doesNotMatch(body, /MofuEditor|MofuControl|MofuDraft|MofuDecimal/)
    }
  }
})
