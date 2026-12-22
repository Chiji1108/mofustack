import { lazy, Suspense, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { CircleAlert, Download } from 'lucide-react'
import { useLang } from '../ui/lang'

const Editor = lazy(() => import('./editor'))

export function CodePanel(props: ComponentProps<typeof Editor>) {
  // Keep the server HTML readable. CodeMirror loads only on the interactive editor route.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const fallback = <pre className="plain-code">{props.value}</pre>
  return <Suspense fallback={fallback}>{mounted ? <Editor {...props} /> : fallback}</Suspense>
}

export function DownloadButton({ value, name }: { value: string; name: string }) {
  const { t } = useLang()
  const label = t('Download', 'ダウンロード') + ' ' + name
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      title={label}
      onClick={() => {
        const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }))
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = name
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      }}
    >
      <Download size={16} />
    </button>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <div className="problem" role="alert">
      <CircleAlert size={17} />
      <div>{children}</div>
    </div>
  )
}

export function Try({ choices, choose }: { choices: readonly string[]; choose: (value: string) => void }) {
  const { t } = useLang()
  return (
    <div className="try">
      <span>{t('Try', '入力例')}</span>
      {choices.map((item) => (
        <button key={item} type="button" onClick={() => choose(item)}>
          {item}
        </button>
      ))}
    </div>
  )
}
