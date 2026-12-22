import { infer } from './inference.ts'
import type { Answer } from './engine.ts'

self.onmessage = ({ data }: { data: { id: number; source: Extract<Answer, { type: 'types' }> } }) => {
  try {
    self.postMessage({ id: data.id, answer: infer(data.source) })
  } catch {
    self.postMessage({ id: data.id, answer: { type: 'failed' } })
  }
}
