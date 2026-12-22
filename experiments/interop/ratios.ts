import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fromBinary, fromJson, toJson } from '@bufbuild/protobuf'
import { orderBy } from '@mofustack/schema'
import { ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'
import { binary64Matrix } from '../../tests/values/binary64.ts'
import { ReceiptChangeSchema, TransferSchema } from './build/es/receipt_pb.js'
import { fields } from './adapters.ts'

/** Derive the oracle directly from the source bits. Never format a SQL value for comparison. */
export function verifyRatios(work: string) {
  const samples = binary64Matrix()
  const read = (file: string) => readFileSync(join(work, file))
  const raw = read('ratios-default.bin')
  assert.equal(raw.length, 8 * samples.length)
  // Record the negative control, without requiring future serde_json releases to keep losing precision.
  const differences = samples.filter(({ expected }, i) => raw.readDoubleBE(8 * i) !== expected.value.ratio)
  const byRatio = orderBy(ReceiptPatch, 'ratio')
  const ordered = samples.map((s, index) => ({ rowid: index + 1, patch: s.expected.value }))
    .sort((a, b) => byRatio(a.patch, b.patch)).map(s => s.rowid)
  for (const name of ['a', 'b']) {
    const restored = JSON.parse(read(`ratios-${name}.json`).toString('utf8'))
    const db = new DatabaseSync(join(work, name + '.sqlite'), { readOnly: true })
    try {
      const values = db.prepare('SELECT ratio FROM ratio_samples ORDER BY rowid').all()
      assert.equal(restored.length, samples.length)
      assert.equal(values.length, samples.length)
      for (const [i, { id, expected }] of samples.entries()) {
        assert.equal(values[i]!.ratio, expected.value.ratio, `SQLite ${name} ${id}`)
        assert.deepEqual(restored[i], expected.value, `Swift ${name} ${id}`)
      }
      const ids = db.prepare('SELECT rowid FROM ratio_samples ORDER BY ratio, rowid').all().map(row => row.rowid)
      assert.deepEqual(ids, ordered)
    } finally { db.close() }
  }
  for (const lang of ['kotlin', 'rust']) {
    const messages = fromBinary(TransferSchema, read(`ratios-${lang}.pb`))
    assert.equal(messages.version, 1)
    assert.equal(messages.patches.length, samples.length)
    for (const [i, wire] of messages.patches.entries()) {
      const { id, expected } = samples[i]!
      assert.deepEqual(ReceiptPatch.parse(fields(wire)), expected.value, `${lang} Protobuf ${id}`)
      const raw = JSON.stringify(toJson(ReceiptChangeSchema, wire))
      const restored = fromJson(ReceiptChangeSchema, JSON.parse(raw))
      assert.deepEqual(ReceiptPatch.parse(fields(restored)), expected.value, `${lang} ProtoJSON ${id}`)
    }
  }
  console.log(`serde_json · changed values with default features: ${differences.length} · with generated crate: 0`)
  console.log(`binary64 · ${samples.length} bit patterns · both DBs, SQLite order, Swift JSON, Kotlin / Rust Protobuf and ProtoJSON`)
}
