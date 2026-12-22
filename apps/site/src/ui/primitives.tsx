import { Check, Copy, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLang } from './lang'

export function Mark({ lang }: { lang: 'typescript' | 'swift' | 'rust' | 'kotlin' }) {
  return (
    <img
      className="language-mark"
      src={`/brand/marks/${lang}.svg`}
      alt=""
      width="20"
      height="20"
      draggable={false}
    />
  )
}

export function CopyButton({
  value,
  label,
  title: hint,
  className = '',
}: {
  value: string | (() => Promise<string>)
  label?: string
  title?: string
  className?: string
}) {
  const { t } = useLang()
  const [phase, setPhase] = useState<'idle' | 'done' | 'failed'>('idle')
  const timer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    clearTimeout(timer.current)
    try {
      if (typeof value === 'string') await navigator.clipboard.writeText(value)
      else if (typeof ClipboardItem !== 'undefined') {
        const blob = value().then((text) => new Blob([text], { type: 'text/plain' }))
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
      } else await navigator.clipboard.writeText(await value())
      setPhase('done')
    } catch {
      setPhase('failed')
    }
    timer.current = window.setTimeout(() => setPhase('idle'), 2300)
  }
  const title =
    phase === 'idle'
      ? (label ?? hint ?? t('Copy code', 'コードをコピー'))
      : phase === 'done'
        ? t('Copied', 'コピーしました')
        : t('Could not copy', 'コピーできません')
  const Icon = phase === 'done' ? Check : phase === 'failed' ? X : Copy
  return (
    <button
      type="button"
      className={`copy ${className}`}
      data-phase={phase}
      aria-label={title}
      title={title}
      onClick={copy}
    >
      <Icon size={16} aria-hidden="true" />
      {label && <span>{title}</span>}
      <span role="status" className="sr-only">
        {phase !== 'idle' && title}
      </span>
    </button>
  )
}

export function Switches<T extends string>({
  values,
  selected,
  choose,
  label,
  render,
  className = '',
}: {
  values: readonly T[]
  selected: T
  choose: (v: T) => void
  label: string
  render: (v: T) => ReactNode
  className?: string
}) {
  return (
    <div
      className={`switches ${className}`}
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        const i = values.indexOf(selected)
        const next =
          event.key === 'ArrowLeft'
            ? (i + values.length - 1) % values.length
            : event.key === 'ArrowRight'
              ? (i + 1) % values.length
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? values.length - 1
                  : -1
        if (next < 0) return
        event.preventDefault()
        choose(values[next]!)
        event.currentTarget.querySelectorAll('button')[next]?.focus()
      }}
    >
      {values.map((v) => (
        <button key={v} type="button" onClick={() => choose(v)} aria-pressed={v === selected}>
          {render(v)}
        </button>
      ))}
    </div>
  )
}
