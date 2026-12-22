import { changedFields, diff, json, roundDecimal, sameValue, toDate } from '@mofustack/schema'
import { Receipt, ReceiptPatch } from './mofu.schema.ts'

const receipt = Receipt.create({
  id: 'DCB5F442-705A-4EAA-9786-E18F08344AB9',
  title: 'Letterpress', seats: 0, paid: false,
  balance: -9223372036854775808n,
  sequence: 18446744073709551615n,
  reference: 100000000000000000000000000000000000007n,
  price: '125.5', ratio: 0.25,
  day: '2028-03-01', opens: '09:00',
  createdAt: '2028-03-01T08:00:00.123456789+09:00',
  ticket: new Uint8Array([0, 255, 128]),
})

const codec = json(Receipt.output)
const body = codec.stringify(receipt)
const restored = codec.parse(body)
console.log(body)
console.log('Same receipt', sameValue(Receipt, receipt, restored))

const amount = roundDecimal('125.555', Receipt.shape.price, 'halfEven')
const shown = toDate(receipt.createdAt, { precision: 'floor' })
console.log('Rounded', amount, 'Displayed', shown.toISOString())

const updated = ReceiptPatch.applyTo(restored, { opens: '09:00:00', price: '125.50', memo: null })
console.log('Changed fields', changedFields(Receipt, restored, updated)) // ['memo']
console.log('Patch', diff(ReceiptPatch, restored, updated)) // { memo: null }
