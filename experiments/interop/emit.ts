import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseIR } from '@mofustack/schema/ir'
import { v2 } from './v2.ts'
import { plan, checkEvolution } from './plan.ts'
import tags from './tags.json' with { type: 'json' }

const ir = parseIR(JSON.parse(readFileSync('../../examples/receipt/generated/schema.ir.json', 'utf8')))
const result = plan(ir, tags)
const update = process.argv.includes('--write')
checkEvolution(result.contract, v2.contract)
for (const [file, current] of [['generated/contract.json', result], ['generated/contract_v2.json', v2]] as const) {
  if (existsSync(file)) checkEvolution(JSON.parse(readFileSync(file, 'utf8')), current.contract)
}
if (update) mkdirSync('generated', { recursive: true })
for (const [name, body] of Object.entries({
  'schema_v2.sql': v2.ddl,
  'receipt_v2.proto': v2.proto,
  'contract_v2.json': JSON.stringify(v2.contract, null, 2) + '\n',
  'schema.sql': result.ddl,
  'insert.sql': result.insert,
  'receipt.proto': result.proto,
  'contract.json': JSON.stringify(result.contract, null, 2) + '\n',
})) {
  const file = 'generated/' + name
  if (update) writeFileSync(file, body)
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== body) {
    throw new Error(`Stale mapping ${file}. Review tags.json, then run npm run generate in experiments/interop.`)
  }
}
console.log('Receipt storage and wire fixtures match schema IR v' + ir.version)
