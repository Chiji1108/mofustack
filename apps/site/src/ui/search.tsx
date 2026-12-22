import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CornerDownLeft, FileText, Hash, Search as Lens, X } from 'lucide-react'
import { useLang } from './lang'
import type { SearchResult } from '../guide'

function normalize(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\(\)|[\s.・_-]+/gu, ' ')
    .trim()
}

function match(entry: SearchResult, parts: string[]) {
  const { title, text, href, group } = entry
  const name = normalize(title)
  const target = normalize(href + ' ' + group)
  const body = normalize(text)
  let score = 0
  for (const q of parts) {
    const pos = body.indexOf(q)
    if (q === name) score += 100
    else if (name.startsWith(q)) score += 65
    else if (name.includes(q)) score += 48
    else if (target.includes(q)) score += 26
    else if (pos >= 0) score += 13 - Math.min(12, pos / 20)
    else return 0
  }
  return score
}

function results(index: SearchResult[], input: string, base: string) {
  const query = normalize(input)
  if (!query) {
    const featured = [
      '/docs/start',
      '/docs/schema',
      '/docs/generate',
      '/docs/forms',
      '/docs/api',
      '/playground',
    ]
    return featured
      .map((path) => index.find((row) => row.href === base + path))
      .filter((row) => row !== undefined)
  }
  const terms = query.split(' ').filter(Boolean).slice(0, 10)
  return index
    .map((entry) => ({ entry, score: match(entry, terms) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 18)
    .map((row) => row.entry)
}

function Excerpt({ query, text }: { query: string; text: string }) {
  const needle = query.trim().split(/\s+/)[0]?.replace(/\(\)$/, '') ?? ''
  if (needle.length < 2) return null
  const start = text.toLowerCase().indexOf(needle.toLowerCase())
  if (start < 0) return null
  const end = start + needle.length
  return (
    <small className="hit">
      {start > 14 ? '…' : ''}
      {text.slice(Math.max(0, start - 14), start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end, end + 60)}
    </small>
  )
}

export function Search({ close }: { close: () => void }) {
  const { lang, t, ja } = useLang()
  const dialog = useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState('')
  const [index, setIndex] = useState<SearchResult[]>([])
  const [failed, setFailed] = useState(false)
  const [active, set] = useState(0)
  const entries = results(index, q, ja ? '/ja' : '')
  const label = t('Search docs', 'ドキュメントを検索')
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    const controller = new AbortController()
    fetch('/search-' + lang + '.json', { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error()
        setIndex(await r.json())
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => {
      controller.abort()
      modal.close()
    }
  }, [lang])
  useEffect(() => {
    dialog.current?.querySelector('#result-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active])
  return (
    <dialog
      aria-label={label}
      className="search-modal"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="search-shell">
        <div className="search-field">
          <Lens size={20} />
          <input
            role="combobox"
            type="search"
            maxLength={160}
            spellCheck="false"
            autoComplete="off"
            aria-label={label}
            aria-autocomplete="list"
            aria-controls="search-options"
            aria-expanded
            aria-activedescendant={entries[active] ? 'result-' + active : undefined}
            value={q}
            placeholder={t('Search guides, APIs, examples…', 'ガイド、API、サンプルを検索…')}
            onChange={(e) => {
              setQ(e.target.value)
              set(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                close()
                return
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                if (entries.length)
                  set((active + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length)
              }
              if (e.key === 'Enter' && entries[active]) {
                window.location.assign(entries[active]!.href)
                close()
              }
            }}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Close search', '検索を閉じる')}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <div className="search-heading" role="status">
          {failed
            ? t('Search could not load. Try again.', '読み込みに失敗しました。もう一度お試しください。')
            : !index.length
              ? t('Loading…', '読み込み中…')
              : q
                ? entries.length
                  ? t('Results', '検索結果')
                  : t(
                      'No results. Try a field name like decimal.',
                      '該当なし。decimal などの型名も試してみてください。',
                    )
                : t('Quick links', 'よく使うページ')}
        </div>
        <div id="search-options" role="listbox" aria-label={t('Results', '検索結果')}>
          {entries.map(({ title, group, href, text }, n) => {
            const Icon = href.includes('#') ? Hash : FileText
            return (
              <a
                key={href}
                id={'result-' + n}
                role="option"
                aria-selected={active === n}
                tabIndex={-1}
                href={href}
                onClick={close}
                onMouseMove={() => set(n)}
              >
                <Icon size={17} />
                <div>
                  <span>{title}</span>
                  <small>{group}</small>
                  {q && <Excerpt text={text} query={q} />}
                </div>
                <ArrowRight className="end" size={15} />
              </a>
            )
          })}
        </div>
        <div className="search-hints">
          <span>↑ ↓ {t('Navigate', '選択')}</span>
          <span>
            <CornerDownLeft size={13} /> {t('Open', '開く')}
          </span>
          <span>Esc {t('Close', '閉じる')}</span>
        </div>
      </div>
    </dialog>
  )
}
