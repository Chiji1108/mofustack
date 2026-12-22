import { useEffect, useState } from 'react'
import { Braces, PanelsTopLeft, Combine, ShieldCheck } from 'lucide-react'
import { useLang } from '../ui/lang'
import { Switches } from '../ui/primitives'
import { Sandbox, type LabQuery } from '../play/sandbox'
import { TicketDemo } from '../play/ticket'
import { Values } from '../play/values'
import '../play/play.css'

const tabs = ['schema', 'forms', 'values'] as const
function current(): LabQuery {
  const query = new URLSearchParams(window.location.search)
  return {
    tab: query.get('tab') ?? undefined,
    example: query.get('example') ?? undefined,
    view: query.get('view') ?? undefined,
    kind: query.get('kind') ?? undefined,
  }
}

export function Playground() {
  const { t } = useLang()
  const [locationQuery, setQuery] = useState<LabQuery>()
  const query = locationQuery ?? {}
  const [seen, visit] = useState(() => new Set<string>())
  useEffect(() => {
    const update = () => setQuery(current())
    update()
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  const write = (next: LabQuery) => {
    const state = { ...query, ...next }
    setQuery(state)
    const params = new URLSearchParams()
    if (state.tab && state.tab !== 'schema') params.set('tab', state.tab)
    if (!state.tab || state.tab === 'schema') {
      if (state.example) params.set('example', state.example)
      if (state.view) params.set('view', state.view)
    }
    if (state.kind && state.tab === 'values') params.set('kind', state.kind)
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params.toString() : ''))
  }
  const section = tabs.find((k) => k === query.tab) ?? 'schema'
  useEffect(() => {
    if (locationQuery && !seen.has(section)) visit((previous) => new Set([...previous, section]))
  }, [section, locationQuery, seen])
  const options = {
    schema: (
      <>
        <Braces size={16} />
        {t('Schema', 'スキーマ')}
      </>
    ),
    forms: (
      <>
        <PanelsTopLeft size={16} />
        {t('Forms', 'フォーム')}
      </>
    ),
    values: (
      <>
        <Combine size={16} />
        {t('Values', '共通型')}
      </>
    ),
  }
  return (
    <div className="play-root">
      <div className="play-top">
        <h1>{t('Playground', 'プレイグラウンド')}</h1>
        <Switches
          className="lab-tabs"
          values={tabs}
          selected={section}
          choose={(tab) => write({ tab })}
          label={t('Playground', 'プレイグラウンド')}
          render={(v) => options[v]}
        />
        <div className="private">
          <ShieldCheck size={16} />
          {t('Runs in your browser', 'ブラウザー内で実行')}
        </div>
      </div>
      {(seen.has('schema') || section === 'schema') && (
        <div hidden={section !== 'schema'}>
          <Sandbox query={query} write={write} />
        </div>
      )}
      {(seen.has('forms') || section === 'forms') && (
        <div hidden={section !== 'forms'}>
          <TicketDemo />
        </div>
      )}
      {(seen.has('values') || section === 'values') && (
        <div hidden={section !== 'values'}>
          <Values selected={query.kind} change={(kind) => write({ kind })} />
        </div>
      )}
    </div>
  )
}
