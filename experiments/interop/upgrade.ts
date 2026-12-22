import assert from 'node:assert/strict'
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fromBinary, fromJson, toBinary, toJson } from '@bufbuild/protobuf'
import { changedFields, orderBy } from '@mofustack/schema'
import { ReceiptPatch, type Receipt } from '../../examples/receipt/mofu.schema.ts'
import { TransferSchema as TransferV1 } from './build/es/receipt_pb.js'
import { TransferSchema as TransferV2, type ReceiptRow } from './build/es/receipt_v2_pb.js'
import { fields, model, reject, stored } from './adapters.ts'
import { ReceiptV2, UpdateV2, v2 } from './v2.ts'

function extended(row: ReceiptRow): ReceiptV2 {
  const reaction = row.reactionState
  if (reaction.case === 'reactionNull' && reaction.value !== 0) reject('reaction', 'enum.value')
  return ReceiptV2.output.parse({
    ...model(row),
    ...(reaction.case && { reaction: reaction.case === 'reaction' ? reaction.value : null }),
    ...(row.points !== undefined && { points: row.points }),
  })
}

function readAll(db: DatabaseSync) {
  const query = db.prepare('SELECT * FROM receipts ORDER BY rowid')
  query.setReadBigInts(true)
  return query.all().map(row => {
    const bytes = row.points
    assert(bytes === null || (bytes instanceof Uint8Array && bytes.length === 8))
    assert(row.reaction_present === 1n || (row.reaction_present === 0n && row.reaction === null))
    return ReceiptV2.output.parse({
      ...stored(row),
      ...(row.reaction_present === 1n && { reaction: row.reaction }),
      ...(bytes !== null && { points: new DataView(bytes.buffer, bytes.byteOffset, 8).getBigUint64(0, false) }),
    })
  })
}

function pointsBytes(points?: bigint) {
  if (points === undefined) return null
  const bytes = new Uint8Array(8)
  new DataView(bytes.buffer).setBigUint64(0, points, false)
  return bytes
}

// Migrate only the private lab copy. This is an explicit one-off migration for this fixture.
function migrate(db: DatabaseSync) {
  const keys = db.prepare('SELECT * FROM receipts').columns().map(c => '"' + c.name + '"').join(', ')
  db.exec(`BEGIN IMMEDIATE;
    ALTER TABLE receipts RENAME TO old_receipts;
    ${v2.ddl}
    INSERT INTO receipts (rowid, ${keys}, reaction_present) SELECT rowid, ${keys}, 0 FROM old_receipts;
    DROP TABLE old_receipts;
    PRAGMA user_version = 2;
    COMMIT;`)
}

export function verifyUpgrade(work: string, originals: Receipt[]) {
  const read = (name: string) => new Uint8Array(readFileSync(join(work, name)))
  const older = fromBinary(TransferV2, read('kotlin.pb'))
  assert.equal(older.version, 1)
  assert.deepEqual(older.rows.map(extended), originals)
  const future = fromBinary(TransferV2, read('opaque.pb'))
  assert.equal(future.version, 2)
  assert.equal(future.$unknown?.[0]?.no, 120)
  const icons = ['👨‍👩‍👧‍👦', '👍🏻', '🐾', '🇯🇵', '1️⃣', '❤️', null, undefined]
  const points = [18446744073709551615n, 0n, 9007199254740993n, undefined]
  const expected = originals.map((receipt, i) => {
    const icon = icons[i % icons.length], reward = points[i % points.length]
    return { ...receipt, ...(icon !== undefined && { reaction: icon }), ...(reward !== undefined && { points: reward }) }
  })
  const received = future.rows.map(extended)
  assert.deepEqual(received, expected)
  const java = fromBinary(TransferV2, read('java-relay.pb'))
  assert.deepEqual(java.$unknown, future.$unknown)
  assert.deepEqual(java.rows.map(extended), expected)
  // A v1 ES binary relay retains unknowns. Passing through v1 ProtoJSON discards them.
  const legacy = fromBinary(TransferV1, read('future.pb'))
  const binary = fromBinary(TransferV2, toBinary(TransferV1, legacy))
  assert.deepEqual(binary.$unknown, future.$unknown)
  assert.deepEqual(binary.rows.map(extended), expected)
  const viaJson = fromJson(TransferV1, toJson(TransferV1, legacy))
  const dropped = fromBinary(TransferV2, toBinary(TransferV1, viaJson))
  assert.equal(dropped.$unknown, undefined)
  assert.deepEqual(dropped.rows.map(extended), originals)
  // A v1 prost decode/re-encode loses the added fields on rows too. The opaque relay retained them.
  const loss = fromBinary(TransferV2, read('unknown-lost.pb'))
  assert.deepEqual(loss.rows.map(extended), originals)
  assert.deepEqual(changedFields(ReceiptV2, received[0]!, extended(loss.rows[0]!)), ['reaction', 'points'])

  const path = join(work, 'upgrade.sqlite')
  copyFileSync(join(work, 'b.sqlite'), path)
  const db = new DatabaseSync(path)
  try {
    migrate(db)
    assert.deepEqual(readAll(db), originals)
    const save = db.prepare('UPDATE receipts SET reaction = ?, reaction_present = ?, points = ? WHERE id = ?')
    db.exec('BEGIN IMMEDIATE')
    for (const row of received) {
      const r = save.run(row.reaction ?? null, Number(Object.hasOwn(row, 'reaction')), pointsBytes(row.points), row.id)
      assert.equal(r.changes, 1)
    }
    db.exec('COMMIT')
    assert.deepEqual(readAll(db), expected)
    for (const key of ['reaction', 'points'] as const) {
      const ids = db.prepare(`SELECT id FROM receipts ORDER BY ${v2.orderBy.get(key)}, rowid`).all().map(r => r.id)
      assert.deepEqual(ids, received.toSorted(orderBy(ReceiptV2, key)).map(row => row.id))
    }
    // The old writer sent just a clear operation. Do not replace the row with the old shape.
    const changes = fromBinary(TransferV1, read('rust.pb')).patches
    const patch = ReceiptPatch.parse(fields(changes[2]!))
    assert.deepEqual(patch, { memo: null })
    const after = UpdateV2.applyTo(received[0]!, patch)
    assert.deepEqual(changedFields(ReceiptV2, received[0]!, after), ['memo'])
    assert.equal(after.memo, null)
    assert.equal(db.prepare('UPDATE receipts SET memo = ?, memo_present = 1 WHERE id = ?').run(after.memo, after.id).changes, 1)
    expected[0] = after
    future.rows[0]!.memoState = { case: 'memoNull', value: 0 }
    const returned = fromBinary(TransferV2, toBinary(TransferV2, future))
    assert.equal(returned.$unknown?.[0]?.no, 120)
    assert.deepEqual(returned.rows.map(extended), expected)
    // A storage class alone cannot prove the emoji constraint. Check the typed read after tampering.
    db.exec("SAVEPOINT bad; UPDATE receipts SET reaction = '🐾🐾', reaction_present = 1 WHERE rowid = 1")
    assert.throws(() => readAll(db), /reaction.*format.emoji/)
    db.exec('ROLLBACK TO bad; RELEASE bad')
  } finally {
    db.close()
  }
  const reopened = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(reopened.prepare('PRAGMA user_version').get()?.user_version, 2)
    assert.equal(reopened.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
    assert.deepEqual(readAll(reopened), expected)
  } finally {
    reopened.close()
  }
  console.log('Relay · Java / ES binary preserved new fields · v1 ProtoJSON / prost re-encode lost them')
  console.log('Upgrade · 48 v1 → v2 rows · reaction and uint64 points survived a v1 patch and SQLite reopen')
}
