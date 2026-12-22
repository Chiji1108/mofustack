import { run, type RequestData } from './engine.ts'
import templates from '../generated/templates.json'

self.onmessage = ({ data }: MessageEvent<RequestData & { id: number }>) => {
  const answer = run(data, (file) => {
    const text = (templates as Record<string, string>)[file]
    if (!text) throw new Error(`Missing native template ${file}`)
    return text
  })
  self.postMessage({ id: data.id, answer })
}
