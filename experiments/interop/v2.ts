import { emoji, uint64, type Infer } from '@mofustack/schema'
import { toIR } from '@mofustack/schema/ir'
import { Receipt, ReceiptId } from '../../examples/receipt/mofu.schema.ts'
import { plan } from './plan.ts'
import tags from './tags.json' with { type: 'json' }

// Only this project opts into storage. A newly deployed client adds two fields.
export const ReceiptV2 = Receipt.extend({
  reaction: emoji().nullable().optional(),
  points: uint64().optional(),
})
export const UpdateV2 = ReceiptV2.omit('id').partial()
export type ReceiptV2 = Infer<typeof ReceiptV2>

export const v2 = plan(toIR({ ReceiptId, Receipt: ReceiptV2, ReceiptPatch: UpdateV2 }), {
  version: 2,
  fields: { ...tags.fields, reaction: 18, reactionNull: 19, points: 20 },
  retired: tags.retired,
})
