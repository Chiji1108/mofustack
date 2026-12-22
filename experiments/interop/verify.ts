import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fromBinary, fromJson, toJson } from '@bufbuild/protobuf'
import { ReceiptRowSchema, TransferSchema } from './build/es/receipt_pb.js'
import { array, changedFields, diff, json, orderBy, sameValue, ValidationError } from '@mofustack/schema'
import { fields, model, stored } from './adapters.ts'
import { verifyRatios } from './ratios.ts'
import { verifyUpgrade } from './upgrade.ts'
import { toIR } from '@mofustack/schema/ir'
import { Receipt, ReceiptId, ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'
import { journeyDiffKeys, journeyPatches, journeyRows, journeySaves } from '../../tests/values/journey.ts'
import { plan } from './plan.ts'
import tags from './tags.json' with { type: 'json' }
import failures from './wire-failures.json' with { type: 'json' }

const work = process.argv[2]!
const read = (file: string) => readFileSync(join(work, file))
const rows = journeyRows(), patches = journeyPatches(), saves = journeySaves(rows[0]!, patches)
const receipt = json(Receipt.output)
const incomplete = json(array(Receipt).output).safeParse(read('incomplete.json').toString())
assert(!incomplete.success)
assert.deepEqual(incomplete.error.issues.map(({ code, path }) => ({ code, path })), [
  { code: 'required', path: [1, 'currency'] },
])
console.log('Stored JSON · missing currency rejected in all four languages')
const mapping = plan(toIR({ Receipt, ReceiptId, ReceiptPatch }), tags)

function checkRow(actual: Receipt, expected: Receipt, label: string) {
  assert(sameValue(Receipt, actual, expected), label)
  assert.deepEqual(actual, expected, label)
  assert.deepEqual(changedFields(Receipt, actual, expected), [], label)
}

function checkProto(file: string) {
  const message = fromBinary(TransferSchema, read(file))
  assert.equal(message.version, tags.version)
  assert.equal(message.rows.length, rows.length)
  for (const [i, wire] of message.rows.entries()) {
    checkRow(model(wire), rows[i]!, file + ' / ' + i)
    // ProtoJSON is a separate mapping. Its 64-bit seats field is a string, its Timestamp may be shorter.
    const asJson = toJson(ReceiptRowSchema, wire)
    const decoded = fromJson(ReceiptRowSchema, JSON.parse(JSON.stringify(asJson)))
    checkRow(model(decoded), rows[i]!, 'ProtoJSON / ' + i)
  }
  assert.equal(message.patches.length, patches.length)
  let current = rows[0]!
  for (const [i, change] of message.patches.entries()) {
    const patch = ReceiptPatch.parse(fields(change))
    assert.deepEqual(patch, patches[i])
    current = ReceiptPatch.applyTo(current, patch)
    checkRow(current, saves[i]!, file + ' / patch ' + i)
  }
}

const by = Receipt.shape
const sortKeys = Object.keys(by) as (keyof Receipt)[]
const orders = new Map(sortKeys.map(key => [key, rows.toSorted(orderBy(Receipt, key)).map(r => r.id)]))
function checkOrder() {
  for (const host of ['swift-a', 'swift-b', 'kotlin', 'rust']) {
    const observed: unknown = JSON.parse(read(host + '-order.json').toString('utf8'))
    assert.deepEqual(observed, Object.fromEntries(orders), host + ' / sorted IDs')
  }
  console.log(`Order · ${orders.size} fields × 4 languages · absent < null < value · stable ties`)
}

function checkDisk(device: 'a' | 'b') {
  const db = new DatabaseSync(join(work, device + '.sqlite'), { readOnly: true })
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
    const read = (table: string) => {
      const statement = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`)
      statement.setReadBigInts(true)
      return statement.all().map(stored)
    }
    const back = read('receipts')
    assert.equal(back.length, rows.length)
    back.forEach((r, i) => checkRow(r, rows[i]!, device + ' / ' + i))
    if (device === 'b') assert.deepEqual(read('applied'), saves.slice(-1))
    const order = (sql: string) => db.prepare(`SELECT id FROM receipts ORDER BY ${sql}, rowid`).all().map(row => row.id)
    for (const [field, ids] of orders) {
      const sql = mapping.orderBy.get(field)
      assert(sql)
      assert.deepEqual(order(sql), ids, field + ' / ' + device)
      if (field === 'price' || field === 'reference') assert.notDeepEqual(order(field), ids)
    }
    const clock = mapping.orderBy.get('opens')
    const result = db.prepare(`SELECT id FROM receipts WHERE ${clock} = '09:00:00' ORDER BY rowid`).all()
    assert.deepEqual(result.map(r => r.id), rows.filter(r => sameValue(by.opens, r.opens, '09:00')).map(r => r.id))
    console.log(`Node · SQLite ${db.prepare('SELECT sqlite_version() v').get()?.v} · ${device}.sqlite · ${back.length} rows and ${orders.size} SQL orderings`)
  } finally { db.close() }
}

function probes() {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE probes(i INTEGER, a DECIMAL(20,2), f REAL, t TEXT, b BLOB)')
    db.prepare('INSERT INTO probes VALUES(?,?,?,?,?)').run(9223372036854775807n, '999999999999999999.99', NaN, 'A\0B', new Uint8Array())
    const read = db.prepare('SELECT i, a, f, hex(t) AS h, typeof(b) AS kind FROM probes')
    assert.throws(() => read.get(), /large|range|represent/i)
    read.setReadBigInts(true)
    assert.deepEqual({ ...read.get() }, { i: 9223372036854775807n, a: 1000000000000000000n, f: null, h: '410042', kind: 'blob' })
    db.exec(mapping.ddl)
    db.prepare(mapping.insert).run({
      id: rows[0]!.id, title: 'A', seats: 0, balance: 0n, sequence: new Uint8Array(8), reference: '0',
      price: '0.00', currency: 'usd', ratio: 0, paid: 0, day: rows[0]!.day, opens: '09:00',
      created_at: rows[0]!.createdAt, ticket: new Uint8Array(), memo: null, memo_present: 0,
    })
    for (const update of [
      'paid = 2', 'memo_present = 2', "memo = 'x'", "sequence = X'00'", "ticket = NULL",
      'seats = 9007199254740992', 'ratio = 1e999', "balance = '9223372036854775808'",
    ]) assert.throws(() => db.exec('UPDATE receipts SET ' + update), /constraint|cannot store/i, update)
    // STRICT does not ensure that text is canonical. A damaged row must be checked on read.
    const q = db.prepare('SELECT * FROM receipts')
    q.setReadBigInts(true)
    for (const update of ["price = '0.001'", "price = '1'", "reference = '+1'", "currency = '???'", "day = '2023-02-29'"]) {
      db.exec('SAVEPOINT corrupt')
      db.exec('UPDATE receipts SET ' + update)
      assert.throws(() => stored(q.get()!), /decimal.scale|Expected values to be strictly equal|integer.syntax|enum.value|format.date/, update)
      db.exec('ROLLBACK TO corrupt; RELEASE corrupt')
    }
  } finally { db.close() }
  assert.equal(JSON.parse('9007199254740993'), JSON.parse('9007199254740992'))
  assert.equal(JSON.parse('1.0000000000000000001'), 1)
  console.log('Loss probes · integer conversion, NUMERIC rounding, NaN → NULL, NUL, empty BLOB, 13 bad writes/reads')
}

function verifyDiffs() {
  const swift = json(array(ReceiptPatch).output).parse(read('swift-diffs.json').toString())
  const fromWire = (file: string) => fromBinary(TransferSchema, read(file)).patches.map(change => ReceiptPatch.output.parse(fields(change)))
  const local = saves.map((after, i) => diff(ReceiptPatch, i ? saves[i - 1]! : rows[0]!, after))
  assert.equal(local.length, journeyDiffKeys.length)
  for (const [i, patch] of local.entries()) assert.deepEqual(Object.keys(patch), journeyDiffKeys[i])
  for (const deltas of [local, swift, fromWire('kotlin-diffs.pb'), fromWire('rust-diffs.pb')]) {
    assert.deepEqual(deltas, local)
    let current = rows[0]!
    for (const [i, delta] of deltas.entries()) {
      current = ReceiptPatch.applyTo(current, delta)
      assert(sameValue(Receipt, current, saves[i]!))
    }
    assert.equal(current.opens, '09:00')
  }
  console.log('Diff · 9 minimal updates across four languages, JSON and Protobuf · no representation-only writes')
}

verifyDiffs()
checkOrder()
checkProto('kotlin.pb')
checkProto('rust.pb')
const invalid = fromBinary(TransferSchema, read('invalid.pb'))
assert.equal(invalid.rows.length, failures.length)
for (const [i, raw] of invalid.rows.entries()) {
  const [key, code] = failures[i]!
  assert.throws(() => model(raw), (e: unknown) => {
    assert(e instanceof ValidationError)
    assert.deepEqual(e.issues.map(x => [x.path, x.code]), [[[key], code]])
    return true
  })
}
const future = fromBinary(TransferSchema, read('opaque.pb'))
assert.equal(future.version, 2)
assert.equal(future.$unknown?.[0]?.no, 120)
assert.deepEqual(read('opaque.pb'), read('future.pb'))
assert.equal(fromBinary(TransferSchema, read('unknown-lost.pb')).$unknown, undefined)
console.log(`TypeScript ← Protobuf / ProtoJSON · ${failures.length} bad rows rejected · old prost preserved tag #120 by relaying the original bytes`)

for (const device of ['a', 'b'] as const) {
  const fromSwift: unknown = JSON.parse(read('swift-' + device + '.json').toString('utf8'))
  assert(Array.isArray(fromSwift))
  assert.deepEqual(fromSwift.map(receipt.decode), rows)
  checkDisk(device)
}
verifyRatios(work)
verifyUpgrade(work, rows)
probes()
console.log('The complete round trip preserved all meanings, exact digits, timestamps, bits and presence states.')
