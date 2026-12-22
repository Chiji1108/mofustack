import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'
import { FormApi, standardSchemaValidators } from '@tanstack/form-core'
import { array, boolean, DefinitionError, enumOf, integer, json, object, text, ValidationError } from '@mofustack/schema'
import { jsonSchema, parseIR, toIR } from '@mofustack/schema/ir'
import { Profile } from '../examples/profile/mofu.schema.ts'
import { Settings, SettingsPatch } from './fixtures/mofu.schema.ts'

test('typed creation and unknown input parsing share validation, defaults, normalization and error paths', () => {
  const profile = { name: 'Mofu 🐾', bio: null }
  assert.deepEqual(Profile.create(profile), Profile.parse(profile))
  assert.notEqual(Profile.create(profile), profile)
  assert.deepEqual(Settings.create({}), Settings.parse({}))
  const failures = { ...profile, name: '', age: 151 }
  assert.throws(() => Profile.create(failures), (error: unknown) => {
    assert(error instanceof ValidationError)
    assert.deepEqual(error.issues, Profile.validate(failures))
    return true
  })
  assert.equal(integer().create(-0), 0)
})

test('default values are checked once, never substituted for null or applied to patch keys', () => {
  assert.deepEqual(Settings.parse({ caption: null }), { visibility: 'private', retries: 0, caption: null, active: true })
  assert.deepEqual(SettingsPatch.parse({}), {})
  assert.deepEqual(SettingsPatch.parse({ active: false }), { active: false })
  assert.deepEqual(object({ n: integer().default(-0) }).parse({}), { n: 0 })
  assert.throws(() => Settings.parse({ active: null }), /not_nullable/)
  assert.throws(() => integer().max(5).default(10), /invalid default/)
  assert.throws(() => enumOf('duplicate', 'duplicate'), DefinitionError)
  assert.throws(() => enumOf(''), DefinitionError)
  const standard = json(Settings).schema
  const target = 'draft-2020-12'
  assert.deepEqual(standard.input({ target }).required, [])
  assert.deepEqual(standard.output({ target }).required, ['visibility', 'retries', 'caption', 'active'])
  const ir = toIR({ Settings, SettingsPatch })
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(ir))), ir)
  assert(!JSON.stringify(ir.models[1]).includes('"default"'))
})

test('TanStack Form consumes Profile directly and groups nested issues by field', async () => {
  const form = new FormApi({
    defaultValues: Profile.parse({ name: 'Ada', bio: null }),
    validators: { onChange: Profile },
  })
  const unmount = form.mount()
  try {
    const schema: StandardSchemaV1<Profile> = Profile
    assert.equal(await form.parseValuesWithSchemaAsync(schema), undefined)
    form.setFieldValue('name', '')
    const errors = form.parseValuesWithSchema(Profile)
    assert.deepEqual(errors?.fields.name?.[0]?.path, ['name'])
    assert.match(errors?.fields.name?.[0]?.message ?? '', /at least 1/)
  } finally {
    unmount()
  }
  const errors = standardSchemaValidators.validate({
    validationSource: 'form',
    value: { profiles: [{ name: '', bio: null }] },
  }, object({ profiles: array(Profile) }))
  assert.deepEqual(errors?.fields['profiles[0].name']?.[0]?.path, ['profiles', 0, 'name'])
})

test('Standard JSON Schema uses the IR rules and refuses unsupported targets', () => {
  const schema: StandardJSONSchemaV1<Profile> = json(Profile)
  const { input, output } = schema['~standard'].jsonSchema
  for (const target of ['draft-07', 'draft-2020-12']) {
    assert.deepEqual(input({ target }), jsonSchema(Profile.rule, target))
    assert.deepEqual(output({ target }), input({ target }))
  }
  assert.throws(() => input({ target: 'openapi-3.0' }), /Unsupported/)
})

test('immutable rules compose without changing the original', () => {
  const short = text().max(10)
  const single = short.length(1)
  assert.equal(short.parse('abc'), 'abc')
  assert.equal(single.parse('🐾'), '🐾')
  assert.throws(() => single.parse('e\u0301'), ValidationError)
  assert.throws(() => text().parse('\ud800'), /text.unicode/)
  assert.throws(() => short.max(20).parse('a'.repeat(11)), /text.maxLength/)
  assert.throws(() => integer().positive().parse(0), /integer.minimum/)
  assert.equal(integer().nonnegative().parse(0), 0)
  assert.equal(boolean().parse(false), false)
  assert.throws(() => integer().min(1).max(0), DefinitionError)
  assert.throws(() => array(text()).min(-1), DefinitionError)
  assert.throws(() => short.max(0.5), DefinitionError)
  assert.throws(() => integer().max(Infinity), DefinitionError)
  assert.throws(() => integer().min(2 ** 53), DefinitionError)
  assert.throws(() => single.min(2), /minimum.*above.*maximum/)
  assert.throws(() => Profile.parse({ name: 'A', bio: null, age: undefined }), /age.*type.integer/)
  assert.throws(() => array(text()).parse(Array(1)), /\[0\].*type.text/)
})

test('error paths and order are shared by throwing and Standard validation', () => {
  const input = { age: 155, bio: false, name: '', z: 1, a: true }
  const result = Profile.safeParse(input)
  assert(!result.success)
  assert.deepEqual(result.error.issues.map(i => [i.path, i.code, i.limit]), [
    [['name'], 'text.minLength', 1], [['age'], 'integer.maximum', 150],
    [['bio'], 'type.text', undefined], [['a'], 'unknown_key', undefined], [['z'], 'unknown_key', undefined],
  ])
  const validate = Profile['~standard'].validate
  assert.deepEqual(validate(input), { issues: result.error.issues })
  assert.throws(() => Profile.parse(input), /\$\.age \[integer.maximum\].*150/)
  const inherited: unknown = Object.create({ name: 'hidden', bio: null })
  assert.throws(() => Profile.parse(inherited), /type.object/)
  assert.throws(() => Profile.parse(JSON.parse('{"name":"M","bio":null,"__proto__":{}}')), /unknown_key/)
})

test('IR accepts only supported JSON data and normalizes order and constraints', () => {
  const ir = toIR({ Update: Profile.partial(), Profile })
  assert.deepEqual(ir.models.map(m => m.name), ['Profile', 'Update'])
  assert.deepEqual(parseIR(JSON.parse(JSON.stringify(ir))), ir)
  assert.deepEqual(toIR({ A: object({ x: text().max(3).min(1) }) }),
                   toIR({ A: object({ x: text().min(1).max(3) }) }))
  const external = (value: unknown) => ({ version: 3, models: [{ name: 'A', schema: {
    kind: 'object', fields: [{ name: 'x', optional: false, value }],
  } }] })
  assert.throws(() => parseIR({ ...ir, version: 99 }), /IR.version/)
  assert.throws(() => parseIR({ ...ir, storage: {} }), /IR.storage/)
  assert.throws(() => parseIR(external({ kind: 'integer', minimum: 1.1 })), /safe integer/)
  assert.throws(() => parseIR(external({ kind: 'integer', minimum: 2, maximum: 1 })), /minimum/)
  assert.throws(() => parseIR(external({ kind: 'text', pattern: 'foo' })), /pattern/)
  assert.throws(() => parseIR(external({ kind: 'boolean', transform() {} })), /transform/)
  assert.throws(() => parseIR(external({ kind: 'timestamp' })), /kind/)
  assert.throws(() => parseIR(external({ kind: 'enum', values: ['a', 'a'] })), /distinct/)
  const badDefault = (optional: boolean, fallback: unknown) => ({ version: 3, models: [{ name: 'Bad', schema: {
    kind: 'object', fields: [{ name: 'flag', optional, value: { kind: 'boolean' }, default: fallback }],
  } }] })
  assert.throws(() => parseIR(badDefault(false, false)), /optional input key/)
  assert.throws(() => parseIR(badDefault(true, 'false')), /invalid default/)
  assert.throws(() => toIR({ Broken: integer() }), /object/)
  assert.throws(() => toIR({ helper: () => Profile }), /helper/)
  assert.throws(() => toIR({}), /at least one/)
})
