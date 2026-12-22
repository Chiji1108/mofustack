import { readFileSync } from 'node:fs'
import type { SchemaIR } from '@mofustack/schema/ir'
import type { Target } from '../config.js'
import { emit as render, type BackendOptions } from './portable.js'

export function emit(ir: SchemaIR, targets: readonly Target[], options: BackendOptions) {
  return render(ir, targets, options, file => readFileSync(new URL(`../../native/${file}`, import.meta.url), 'utf8'))
}
