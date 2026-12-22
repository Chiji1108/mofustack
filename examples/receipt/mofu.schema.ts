import {
  bigInteger, boolean, bytes, date, decimal, enumOf, instant, int64, integer, number,
  object, text, time, uint64, uuid, type Infer, type Input,
} from '@mofustack/schema'

export const ReceiptId = uuid().brand('ReceiptId')

export const Receipt = object({
  id: ReceiptId,
  title: text().min(1).max(120),
  seats: integer().min(0),
  balance: int64(),
  sequence: uint64(),
  reference: bigInteger(),
  price: decimal(24, 2),
  currency: enumOf('usd', 'eur', 'jpy').default('usd'),
  ratio: number(),
  paid: boolean(),
  day: date(),
  opens: time(),
  createdAt: instant(),
  ticket: bytes().max(4096),
  memo: text().max(500).nullable().optional(),
})

export const ReceiptPatch = Receipt.omit('id').partial()
export type Receipt = Infer<typeof Receipt>
export type NewReceipt = Input<typeof Receipt>
export type ReceiptPatch = Infer<typeof ReceiptPatch>
