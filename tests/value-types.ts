import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'
import {
  array, codec, decimal, diff, int64, json, object, orderBy, roundDecimal, text, type Decimal, type Infer, type Input, type Instant, type JsonInput, type JsonOutput,
} from '@mofustack/schema'
import { Wallet, WalletForm } from './fixtures/mofu.schema.ts'
import { Receipt, ReceiptPatch, type NewReceipt } from '../examples/receipt/mofu.schema.ts'

const wallet = Wallet.create({})
const start: bigint = wallet.balance
const total: Decimal<24, 2> = wallet.fee
const cutoff: Instant = Wallet.shape.cutoff.fallback
const initial: Input<typeof Wallet> = { fee: '1.1', points: null }
const fresh = WalletForm.create(initial).unset('fee').set('balance', 5n)
const serial: string = json(Wallet).encode(wallet).serial
void [start, total, cutoff, fresh, serial]
// @ts-expect-error no string fallback for a bigint
int64().default('0')
// @ts-expect-error no floating point conversion for decimal defaults
decimal(10, 2).default(0)
// @ts-expect-error an exact default makes the output required
const incomplete: Infer<typeof Wallet> = {}
void incomplete
// @ts-expect-error a defaulted number keeps its typed input in Forms
fresh.set('balance', '1')

const output: StandardSchemaV1<Receipt, Receipt> = Receipt.output
const savedWire: StandardJSONSchemaV1<JsonOutput<typeof Receipt>, JsonOutput<typeof Receipt>> = json(Receipt.output)
const checked: StandardSchemaV1<JsonOutput<typeof Receipt>, Receipt> = json(Receipt.output).decoder
void [output, savedWire, checked]
// @ts-expect-error JSON from a saved record is complete
const incompleteWire: JsonInput<typeof Wallet.output> = {}
void incompleteWire
const wire = json(Receipt)
const spec: StandardJSONSchemaV1<JsonInput<typeof Receipt>, JsonOutput<typeof Receipt>> = wire
const standard: StandardSchemaV1<NewReceipt, Receipt> = Receipt
// @ts-expect-error A domain with bigint and bytes cannot be advertised as JSON.
const wrongJson: StandardJSONSchemaV1<NewReceipt, Receipt> = Receipt
void wrongJson
const decoder: StandardSchemaV1<JsonInput<typeof Receipt>, Receipt> = wire.decoder
declare const stored: JsonOutput<typeof Receipt>
declare const value: Receipt
declare const create: NewReceipt

const made: Receipt = Receipt.create({ ...create, currency: 'jpy', price: '12.50' })
const wireId: string = stored.id
declare const payloadInput: JsonInput<typeof Receipt>
const jsonCurrency: 'usd' | 'jpy' | 'eur' | undefined = payloadInput.currency
void [made, wireId, jsonCurrency]
// @ts-expect-error typed creation takes exact input, not JSON
Receipt.create(stored)
// @ts-expect-error no implicit conversion from binary floating point
Receipt.create({ ...create, price: 12.50 })
// @ts-expect-error invalid currency
Receipt.create({ ...create, currency: 'xxx' })
const balance: bigint = value.balance
const ticket: Uint8Array = value.ticket
const price: Decimal<24, 2> = value.price
const bounded: Decimal<18, 2> = decimal(18, 2).min('0').max('100').parse('1.25')
const precise: Decimal<24, 2> = roundDecimal('3.005', Receipt.shape.price, 'halfEven')
// @ts-expect-error a typed rounded value respects its target scale
const wrongPrecision: Decimal<24, 3> = precise
void [bounded, wrongPrecision]
// @ts-expect-error a bound must be decimal text, never a binary floating-point number
decimal(18, 2).min(0)
const at: Instant = value.createdAt
const currency: 'usd' | 'jpy' | 'eur' = stored.currency
const payload: string[] = [stored.id, stored.balance, stored.sequence, stored.price, stored.ticket]
const newPrice: string = create.price
const changed: Input<typeof ReceiptPatch> = { price: '1.20', balance: 0n, memo: null }
const patchFromEdit: Infer<typeof ReceiptPatch> = diff(ReceiptPatch, value, value)
// @ts-expect-error diff needs the complete checked record, including currency and exact values
diff(ReceiptPatch, value, create)
// @ts-expect-error diff is only defined for a partial() projection
diff(Receipt, value, value)
// @ts-expect-error a projected update cannot expose excluded fields
patchFromEdit.id
const applied: Infer<typeof Receipt> = ReceiptPatch.applyTo(value, changed)
void [spec, standard, decoder, balance, ticket, price, at, currency, payload, newPrice, applied]

// @ts-expect-error use bigint for a signed balance
const invalid: NewReceipt = { ...create, balance: 1 }
// @ts-expect-error use wire strings for large integers
const invalidWire: JsonInput<typeof Receipt> = { ...stored, sequence: 0n }
// @ts-expect-error decimal outputs remember the precision and scale
const wrongScale: Decimal<24, 3> = value.price
// @ts-expect-error loss of precision is never the default
const wrongTime: Instant = new Date().toISOString()
// @ts-expect-error ReceiptPatch cannot replace identities
ReceiptPatch.applyTo(value, { id: value.id })
// @ts-expect-error encoding takes a complete output value, including its defaults
wire.stringify(create)
// @ts-expect-error the scale of a decimal comparison must match
object({ x: decimal(12, 2), y: decimal(12, 3) }).compare('x', '>', 'y')
// @ts-expect-error int64 constraints use bigint literals
int64().min(12)
void [invalid, invalidWire, wrongScale, wrongTime]

const adapter = codec(int64(), { decode: n => ({ n }), encode: obj => obj.n, equals: (a, b) => a.n === b.n })
const parsed: { n: bigint } = adapter.parse(1n)
const encoded: bigint = adapter.encode(parsed)
// @ts-expect-error custom local types cannot be exported as portable fields
object({ balance: adapter })
// @ts-expect-error custom encode must return the domain schema's input type
codec(int64(), { decode: n => n, encode: n => String(n) })
void encoded

const digits = codec(int64(), { decode: n => n.toString(), encode: BigInt })
const asText: string = digits.parse(123n)
// @ts-expect-error the app value inferred from decode is a string, not every input accepted by BigInt
digits.encode(123)
// @ts-expect-error the encoder must handle every decoded string
codec(int64(), { decode: n => n.toString(), encode: (n: '1') => BigInt(n) })
void asText

const byPrice = orderBy(Receipt, 'price')
byPrice(value, value)
orderBy(Receipt, 'memo')
// @ts-expect-error unknown sort field
orderBy(Receipt, 'cost')
// @ts-expect-error a comparison expects parsed output
byPrice(create, create)
// @ts-expect-error an array does not have a portable scalar order
orderBy(object({ items: array(text()) }), 'items')
