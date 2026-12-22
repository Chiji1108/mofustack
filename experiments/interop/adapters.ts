import assert from 'node:assert/strict'
import type { SQLOutputValue } from 'node:sqlite'
import type { ReceiptRow, ReceiptChange } from './build/es/receipt_pb.js'
import {
  bigInteger, formatIssue, fromEpochNanoseconds, json, toSafeNumber, ValidationError, type IssueCode,
} from '@mofustack/schema'
import { Receipt } from '../../examples/receipt/mofu.schema.ts'

const ref = json(bigInteger())

export function reject(key: string, code: IssueCode): never {
  const issue = { path: [key], code }
  throw new ValidationError([{ ...issue, message: formatIssue(issue) }])
}

export function fields(r: Omit<ReceiptRow | ReceiptChange, '$typeName'>) {
  const out: Record<string, unknown> = {}
  for (const key of ['title', 'balance', 'sequence', 'price', 'currency', 'ratio', 'paid', 'day', 'opens', 'ticket'] as const) {
    if (r[key] !== undefined) out[key] = r[key]
  }
  if (r.seats !== undefined) {
    try { out.seats = toSafeNumber(r.seats) }
    catch { reject('seats', 'integer.unsafe') }
  }
  if (r.reference !== undefined) {
    const result = ref.safeDecode(r.reference)
    if (!result.success) reject('reference', result.error.issues[0]!.code)
    out.reference = result.data
  }
  if (r.createdAt !== undefined) {
    const { seconds, nanos } = r.createdAt
    if (nanos < 0 || nanos >= 1_000_000_000) reject('createdAt', 'instant.range')
    try { out.createdAt = fromEpochNanoseconds(seconds * 1_000_000_000n + BigInt(nanos)) }
    catch { reject('createdAt', 'instant.range') }
  }
  if (r.memoState.case === 'memo') out.memo = r.memoState.value
  if (r.memoState.case === 'memoNull') {
    if (r.memoState.value !== 0) reject('memo', 'enum.value')
    out.memo = null
  }
  return out
}

export function model(r: Omit<ReceiptRow, '$typeName'>): Receipt {
  return Receipt.output.parse({ ...fields(r), ...(r.id !== undefined && { id: r.id }) })
}

export function stored(row: Record<string, SQLOutputValue>): Receipt {
  const sequence = row.sequence
  assert(sequence instanceof Uint8Array && sequence.byteLength === 8)
  assert(typeof row.seats === 'bigint' && typeof row.ratio === 'number')
  assert(row.paid === 0n || row.paid === 1n)
  assert(row.memo_present === 1n || (row.memo_present === 0n && row.memo === null))
  const r = Receipt.output.parse({
    id: row.id, title: row.title, seats: toSafeNumber(row.seats), balance: row.balance,
    sequence: new DataView(sequence.buffer, sequence.byteOffset, 8).getBigUint64(0, false),
    reference: ref.decode(row.reference), price: row.price, ...(Object.hasOwn(row, 'currency') && { currency: row.currency }), ratio: row.ratio,
    paid: row.paid === 1n, day: row.day, opens: row.opens, createdAt: row.created_at, ticket: row.ticket,
    ...(row.memo_present === 1n && { memo: row.memo }),
  })
  assert.equal(row.price, r.price)
  assert.equal(row.id, r.id)
  assert.equal(row.created_at, r.createdAt)
  return r
}
