import { useEffect, useRef, useState, type ReactNode } from 'react'
import { TOCProvider, TOCScrollArea } from 'fumadocs-ui/components/toc'
import { TOCItem } from 'fumadocs-core/toc'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenText,
  Braces,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CodeXml,
  FileCode2,
  FileDown,
  FileJson,
  Fingerprint,
  Layers,
  List,
  ListTree,
  MonitorPlay,
  PanelLeft,
  PanelsTopLeft,
  Play,
  Rocket,
  ScrollText,
  Terminal,
  TextCursorInput,
  ToggleLeft,
  Type,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { useLang } from '../ui/lang'
import { CopyButton, Mark, Switches } from '../ui/primitives'
import { sections, type DocData, type DocEntry, type CodeSample } from '../guide'
import catalog from '../generated/docs.json'
import './docs.css'

const icons: Record<string, LucideIcon> = {
  index: BookOpenText,
  start: Rocket,
  schema: Braces,
  validation: CheckCheck,
  models: Layers,
  text: Type,
  values: Fingerprint,
  json: FileJson,
  updates: ListTree,
  forms: PanelsTopLeft,
  'form-state': TextCursorInput,
  generate: Terminal,
  api: BookOpen,
  errors: ClipboardList,
  types: ToggleLeft,
  ir: Workflow,
}

function DocIcon({ name }: { name: string }) {
  if (name === 'rust' || name === 'kotlin' || name === 'swift') return <Mark lang={name} />
  const Icon = icons[name] ?? FileCode2
  return <Icon size={16} aria-hidden="true" />
}

function Navigation({ doc }: { doc: DocEntry }) {
  const { lang, t } = useLang()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current
    const current = box?.querySelector<HTMLElement>('[aria-current=page]')
    if (box && current && current.offsetTop + 100 > box.clientHeight)
      box.scrollTop = current.offsetTop - box.clientHeight / 2
  }, [doc])
  return (
    <div ref={ref} className="docs-menu">
      {sections(t).map((group) => (
        <div key={group.title}>
          <p>{group.title}</p>
          {group.docs.map((id) => {
            const entry = catalog[lang].find((row) => row.id === id)!
            return (
              <a key={id} href={entry.path} aria-current={doc.id === id ? 'page' : undefined}>
                <DocIcon name={id} />
                {entry.title}
              </a>
            )
          })}
        </div>
      ))}
    </div>
  )
}

const titles: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'React',
  bash: 'Shell',
  rust: 'Rust',
  swift: 'Swift',
  kotlin: 'Kotlin',
  json: 'JSON',
  toml: 'Cargo.toml',
  kts: 'Gradle',
}

export function Source({ panes }: { panes: CodeSample[] }) {
  const { t } = useLang()
  const [selected, set] = useState(panes[0]!.lang)
  const active = panes.find((code) => code.lang === selected) ?? panes[0]!
  function label(lang: string): ReactNode {
    const icon =
      lang === 'ts' || lang === 'tsx' ? (
        <Mark lang="typescript" />
      ) : lang === 'rust' || lang === 'kotlin' || lang === 'swift' ? (
        <Mark lang={lang} />
      ) : lang === 'bash' ? (
        <Terminal size={16} />
      ) : (
        <CodeXml size={16} />
      )
    return (
      <>
        {icon}
        {titles[lang] ?? lang}
      </>
    )
  }
  return (
    <figure className="doc-code">
      <figcaption>
        {panes.length > 1 ? (
          <Switches
            values={panes.map((p) => p.lang)}
            label={t('Code language', 'コードの言語')}
            selected={active.lang}
            choose={set}
            render={label}
          />
        ) : (
          <span>{label(active.lang)}</span>
        )}
        <CopyButton value={active.code} />
      </figcaption>
      <div
        className="code-scroll"
        tabIndex={0}
        role="region"
        aria-label={titles[active.lang] ?? active.lang}
        dangerouslySetInnerHTML={{ __html: active.html }}
      />
    </figure>
  )
}

const typeViews = ['all', 'typescript', 'swift', 'kotlin', 'rust'] as const

export function Guide({ doc, content }: { doc: DocEntry; content: DocData }) {
  const { t, url, lang } = useLang()
  const article = useRef<HTMLElement>(null)
  const [selection, setView] = useState<(typeof typeViews)[number]>()
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    if (doc.id !== 'types' || selection || !article.current) return
    const container = article.current
    const resize = () => setCompact(container.clientWidth < 650)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    return () => observer.disconnect()
  }, [doc.id, selection])
  const view = selection ?? (compact ? 'typescript' : 'all')
  const [panel, toggle] = useState<'nav' | 'toc' | null>(null)
  const rows = catalog[lang]
  const group = sections(t).find((g) => g.docs.includes(doc.id))!
  const idx = rows.findIndex((row) => row.id === doc.id)
  const markdown = url('/docs/' + doc.id + '.md')
  const links = (
    <nav className="guide-toc" aria-label={t('On this page', 'このページの見出し')}>
      {content.toc.map((item) => (
        <TOCItem key={item.url} href={item.url} onClick={() => toggle(null)}>
          {item.title}
        </TOCItem>
      ))}
    </nav>
  )
  const items = <Navigation doc={doc} />
  const copy = async () => {
    const response = await fetch(markdown)
    if (!response.ok) throw new Error('Markdown unavailable')
    return await response.text()
  }
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <TOCProvider toc={content.toc} single>
      <div className="docs-layout">
        <nav className="desk-guide" aria-label={t('Documentation', 'ドキュメント')}>
          {items}
        </nav>
        <div className="docs-mobile">
          <button
            type="button"
            aria-expanded={panel === 'nav'}
            onClick={() => toggle(panel === 'nav' ? null : 'nav')}
          >
            <PanelLeft size={16} />
            {t('Guides', 'ガイド')}
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            aria-expanded={panel === 'toc'}
            onClick={() => toggle(panel === 'toc' ? null : 'toc')}
          >
            <List size={16} />
            {t('On this page', '目次')}
            <ChevronDown size={14} />
          </button>
          {panel && (
            <>
              <button className="docs-scrim" aria-label={t('Close', '閉じる')} onClick={() => toggle(null)} />
              <div className="doc-dropdown">{panel === 'nav' ? items : links}</div>
            </>
          )}
        </div>
        <article ref={article} className="article" data-types={doc.id === 'types' ? view : undefined}>
          <div className="doc-bar">
            <div>
              <a href={url('/docs')}>{t('Docs', 'ドキュメント')}</a>
              <ChevronRight size={14} />
              {group.title}
            </div>
            <CopyButton value={copy} className="page-copy" label={t('Copy page', 'ページをコピー')} />
          </div>
          <h1>{doc.title}</h1>
          <p className="lead">{doc.description}</p>
          {doc.id === 'types' && (
            <Switches
              className="type-views"
              label={t('Compare types by language', '型を比較する言語')}
              values={typeViews}
              selected={view}
              choose={setView}
              render={(target) =>
                target === 'all' ? (
                  t('All', 'すべて')
                ) : (
                  <>
                    <Mark lang={target} />
                    <span>{target === 'typescript' ? 'TypeScript' : titles[target]}</span>
                  </>
                )
              }
            />
          )}
          {content.blocks.map((block, n) =>
            'html' in block ? (
              <div key={n} className="prose" dangerouslySetInnerHTML={{ __html: block.html }} />
            ) : (
              <Source key={n} panes={block.panes} />
            ),
          )}
          <div className="doc-end">
            <a href={markdown}>
              <FileDown size={16} />
              {t('View Markdown', 'Markdown で読む')}
            </a>
            <a href={url('/playground')}>
              <MonitorPlay size={16} />
              {t('Playground', 'プレイグラウンド')}
            </a>
          </div>
          <nav className="adjacent" aria-label={t('Related guides', '関連ガイド')}>
            {[rows[idx - 1], rows[idx + 1]].map((entry, pos) =>
              entry ? (
                <a key={entry.path} href={entry.path}>
                  <span>
                    {pos === 0 ? (
                      <>
                        <ArrowLeft size={14} />
                        {t('Previous', '前へ')}
                      </>
                    ) : (
                      <>
                        {t('Next', '次へ')}
                        <ArrowRight size={14} />
                      </>
                    )}
                  </span>
                  <strong>{entry.title}</strong>
                </a>
              ) : (
                <span key={pos} />
              ),
            )}
          </nav>
        </article>
        <aside className="desk-toc">
          <div className="on-this">
            <List size={16} />
            {t('On this page', 'このページの見出し')}
          </div>
          <TOCScrollArea className="toc-area">{links}</TOCScrollArea>
          <div className="guide-extras">
            <a href={markdown}>
              <ScrollText size={15} />
              Markdown
            </a>
            <a href={url('/playground')}>
              <Play size={14} />
              {t('Playground', 'プレイグラウンド')}
            </a>
          </div>
        </aside>
      </div>
    </TOCProvider>
  )
}
