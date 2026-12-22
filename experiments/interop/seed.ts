import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { json } from '@mofustack/schema'
import { binary64Matrix } from '../../tests/values/binary64.ts'
import { journeyRows, journeyPatches, journeySaves } from '../../tests/values/journey.ts'
import { Receipt, ReceiptPatch } from '../../examples/receipt/mofu.schema.ts'

const work = process.argv[2]!
const rows = journeyRows(), patches = journeyPatches()
const codec = json(Receipt)
const stored = rows.map(codec.encode)
writeFileSync(join(work, 'input.json'), JSON.stringify(stored))
// Dropping an existing field must not cause the current default to be applied on read.
const { currency, ...incomplete } = stored[1]!
writeFileSync(join(work, 'incomplete.json'), JSON.stringify([stored[0], incomplete]))
writeFileSync(join(work, 'patches.json'), JSON.stringify(patches.map(json(ReceiptPatch).encode)))
writeFileSync(join(work, 'saves.json'), JSON.stringify(journeySaves(rows[0]!, patches).map(codec.encode)))
const samples = binary64Matrix()
const patch = json(ReceiptPatch)
writeFileSync(join(work, 'ratios.json'), JSON.stringify(samples.map(s => patch.encode(s.expected.value))))
console.log(`TypeScript → JSON · ${rows.length} rows and ${patches.length} cumulative changes`)
