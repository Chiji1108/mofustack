import { form } from '@mofustack/forms'
import type { Input } from '@mofustack/schema'
import { Receipt } from './mofu.schema.ts'

export * from './mofu.schema.ts'
export const ReceiptForm = form(Receipt)
export type ReceiptDraft = Input<typeof ReceiptForm>
