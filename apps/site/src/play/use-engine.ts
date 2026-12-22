import { useEffect, useRef, useState } from 'react'
import { localize } from '../locale'
import type { RequestData, Answer } from './engine'

type Final = Exclude<Answer, { type: 'types' }>
type Message = { answer: Answer | { type: 'failed' }; id: number }

export function useEngine(request: RequestData) {
  const general = useRef<Worker>(null)
  const types = useRef<Worker>(null)
  const [reply, receive] = useState<{ request: RequestData; answer: Final }>()
  const seq = useRef(0)
  const { t } = localize(request.lang)

  useEffect(
    () => () => {
      general.current?.terminate()
      types.current?.terminate()
      general.current = types.current = null
    },
    [],
  )
  useEffect(() => {
    const id = ++seq.current
    let disposed = false
    let timeout: number
    const done = (answer: Final) => {
      clearTimeout(timeout)
      if (!disposed) receive({ request, answer })
    }
    const fail = (timeoutReached: boolean) => {
      if (disposed) return
      general.current?.terminate()
      types.current?.terminate()
      types.current = general.current = null
      done({
        type: 'error',
        line: 0,
        column: 0,
        message: timeoutReached
          ? t(
              'This example took too long. Try a smaller declaration.',
              '処理がタイムアウトしました。宣言を小さくしてみてください。',
            )
          : t(
              'The local worker could not start. Reload this page.',
              'ブラウザー内の処理を開始できません。ページを再読み込みしてください。',
            ),
      })
    }
    function handle({ data }: MessageEvent<Message>) {
      if (disposed || id !== data.id) return
      const { answer } = data
      if (answer.type === 'failed') return fail(false)
      if (answer.type !== 'types') return done(answer)
      try {
        types.current ??= new Worker(new URL('./types.worker.ts', import.meta.url), {
          type: 'module',
          name: 'Mofu types',
        })
        types.current.onmessage = handle
        types.current.onerror = () => fail(false)
        types.current.postMessage({ id, source: answer })
      } catch {
        fail(false)
      }
    }
    const timer = window.setTimeout(() => {
      try {
        general.current ??= new Worker(new URL('./generator.worker.ts', import.meta.url), {
          type: 'module',
          name: 'Mofu declarations',
        })
        general.current.onmessage = handle
        general.current.onerror = () => fail(false)
        timeout = window.setTimeout(() => fail(true), request.view === 'types' ? 18000 : 7000)
        general.current.postMessage({ ...request, id })
      } catch {
        fail(false)
      }
    }, 95)
    return () => {
      disposed = true
      clearTimeout(timeout)
      clearTimeout(timer)
    }
  }, [request])

  const busy = reply?.request !== request
  const answer = reply?.request.view === request.view ? reply.answer : undefined
  return { answer, busy }
}
