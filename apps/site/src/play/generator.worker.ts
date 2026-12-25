import { run, type RequestData } from './engine.ts'

self.onmessage = ({ data }: MessageEvent<RequestData & { id: number }>) => {
  self.postMessage({ id: data.id, answer: run(data) })
}
