import {
  Braces,
  Check,
  ChevronDown,
  Globe2,
  Menu,
  Moon,
  Search as Lens,
  Sun,
  X,
  Layers3,
  ArrowRight,
  PanelsTopLeft,
  Database,
  RefreshCw,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useLang } from './lang'
import { Search } from './search'
import { inLocale } from '../locale'

export function Logo() {
  const { url } = useLang()
  return (
    <a href={url()} className="brand" aria-label="MofuStack">
      <img width="39" height="39" src="/brand/mark.svg" alt="" />
      MofuStack
    </a>
  )
}

function Products() {
  const { t, url } = useLang()
  const items = [
    { path: '/schema', name: 'Mofu Schema', icon: Braces, copy: t('Types and validation', '型と検証') },
    { path: '/forms', name: 'Mofu Forms', icon: PanelsTopLeft, copy: t('Input and editing', '入力と編集') },
    { path: '/orm', name: 'Mofu ORM', icon: Database, copy: t('Local storage', 'ローカル保存') },
    { path: '/sync', name: 'Mofu Sync', icon: RefreshCw, copy: t('Device sync', '端末間同期') },
  ]
  return (
    <div className="product-links">
      {items.map(({ path, name, icon: Icon, copy }, i) => (
        <a key={path} href={url(path)}>
          <span className={'glyph ' + path.slice(1)}>
            <Icon size={19} />
          </span>
          <span>
            <strong>{name}</strong>
            <small>{copy}</small>
          </span>
          {i > 1 && <span className="soon">{t('Planned', '構想中')}</span>}
        </a>
      ))}
    </div>
  )
}

function ThemeButton() {
  const { t } = useLang()
  const label = t('Toggle color theme', 'テーマを切り替える')
  useEffect(() => {
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      let pref: string | null = null
      try {
        pref = localStorage.getItem('mofu-theme')
      } catch {}
      document.documentElement.dataset.theme = pref || (scheme.matches ? 'dark' : 'light')
    }
    scheme.addEventListener('change', update)
    return () => scheme.removeEventListener('change', update)
  }, [])
  return (
    <button
      type="button"
      className="icon-btn toggle-theme"
      aria-label={label}
      title={label}
      onClick={() => {
        const html = document.documentElement
        const theme = html.dataset.theme === 'dark' ? 'light' : 'dark'
        html.dataset.theme = theme
        try {
          localStorage.setItem('mofu-theme', theme)
        } catch {}
      }}
    >
      <Sun className="light-icon" size={19} />
      <Moon className="dark-icon" size={18} />
    </button>
  )
}

export function Header() {
  const { url, t, route, lang } = useLang()
  const navigate = useNavigate()
  const [open, show] = useState<'products' | 'locale' | 'mobile' | 'search' | null>(null)
  const root = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [suffix, setSuffix] = useState('')
  const [shortcut, keys] = useState('⌘ K')
  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform)) keys('Ctrl K')
  }, [])
  const items = [
    ['/docs', t('Docs', 'ドキュメント')],
    ['/playground', t('Playground', 'プレイグラウンド')],
    ['/examples', t('Examples', 'サンプル')],
    ['/benchmarks', t('Benchmarks', 'ベンチマーク')],
  ] as const
  useEffect(() => {
    const close = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) show((value) => (value === 'search' ? value : null))
    }
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show((value) => (value === 'search' ? null : 'search'))
      }
      if (e.key === 'Escape' && open && open !== 'search') {
        root.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
        show(null)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const links = items.map(([path, name]) => (
    <a key={path} aria-current={route.startsWith(path) ? 'page' : undefined} href={url(path)}>
      {name}
    </a>
  ))
  return (
    <>
      <header className="mast" ref={root}>
        <div className="mast-inner">
          <Logo />
          <nav className="primary-nav" aria-label={t('Main', 'メイン')}>
            <div className="menu-wrap">
              <button
                type="button"
                className="trigger"
                aria-expanded={open === 'products'}
                onClick={() => show(open === 'products' ? null : 'products')}
              >
                {t('Products', 'プロダクト')} <ChevronDown size={14} />
              </button>
              {open === 'products' && (
                <div className="flyout products-pop">
                  <Products />
                </div>
              )}
            </div>
            {links}
          </nav>
          <div className="mast-actions">
            <button
              type="button"
              className="find"
              aria-label={t('Search docs', 'ドキュメントを検索')}
              aria-keyshortcuts="Meta+k Control+k"
              aria-haspopup="dialog"
              ref={trigger}
              onClick={() => show('search')}
            >
              <Lens size={16} />
              <span>{t('Search docs', '検索')}</span>
              <kbd aria-hidden="true" data-keys={shortcut} />
            </button>
            <span className="split" />
            <div className="menu-wrap">
              <button
                type="button"
                className="icon-btn locale"
                title={t('Language', '言語')}
                aria-label={t('Language', '言語')}
                aria-expanded={open === 'locale'}
                onClick={() => {
                  setSuffix(location.search + location.hash)
                  show(open === 'locale' ? null : 'locale')
                }}
              >
                <Globe2 size={18} />
                <ChevronDown size={13} />
              </button>
              {open === 'locale' && (
                <div className="flyout locale-pop">
                  {(['en', 'ja'] as const).map((l) => (
                    <a
                      lang={l}
                      key={l}
                      href={inLocale(l, route) + suffix}
                      aria-current={lang === l ? 'page' : undefined}
                      hrefLang={l}
                      onClick={(event) => {
                        if (
                          route !== '/playground' ||
                          event.ctrlKey ||
                          event.metaKey ||
                          event.shiftKey ||
                          event.altKey ||
                          event.button !== 0
                        )
                          return
                        // Keep draft values in React while switching locales. Never put user input in a URL or storage.
                        event.preventDefault()
                        show(null)
                        if (lang !== l) void navigate({ href: inLocale(l, route) + suffix, resetScroll: false })
                      }}
                    >
                      {l === 'en' ? 'English' : '日本語'}
                      {lang === l && <Check size={16} />}
                    </a>
                  ))}
                </div>
              )}
            </div>
            <ThemeButton />
            <button
              className="icon-btn mobile-trigger"
              type="button"
              aria-expanded={open === 'mobile'}
              aria-label={t('Navigation', 'メニュー')}
              onClick={() => show(open === 'mobile' ? null : 'mobile')}
            >
              {open === 'mobile' ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
          {open === 'mobile' && (
            <nav className="mobile-links" aria-label={t('Main', 'メイン')}>
              {links}
              <Products />
            </nav>
          )}
        </div>
      </header>
      {open === 'search' && (
        <Search
          close={() => {
            show(null)
            requestAnimationFrame(() => trigger.current?.focus())
          }}
        />
      )}
    </>
  )
}

export function Footer() {
  const { t, url, lang, route } = useLang()
  return (
    <footer className="footer">
      <div className="wrap">
        <div>
          <Logo />
          <p>{t('Developer preview', '開発プレビュー')}</p>
          {import.meta.env.PROD && (
            <a className="notices" href="/licenses.md">
              {t('Third-party notices', '第三者ライセンス')}
            </a>
          )}
        </div>
        <nav aria-label={t('Products', 'プロダクト')}>
          <h2>{t('Products', 'プロダクト')}</h2>
          <a href={url('/schema')}>Mofu Schema</a>
          <a href={url('/forms')}>Mofu Forms</a>
          <a href={url('/orm')}>
            Mofu ORM <small>{t('Planned', '構想中')}</small>
          </a>
          <a href={url('/sync')}>
            Mofu Sync <small>{t('Planned', '構想中')}</small>
          </a>
        </nav>
        <nav aria-label={t('Learn', 'ガイド')}>
          <h2>{t('Learn', 'ガイド')}</h2>
          <a href={url('/docs')}>{t('Documentation', 'ドキュメント')}</a>
          <a href={url('/docs/start')}>{t('Get started', 'はじめる')}</a>
          <a href={url('/docs/api')}>{t('API reference', 'API リファレンス')}</a>
          <a href="/llms.txt">llms.txt</a>
        </nav>
        <nav aria-label={t('Explore', '試す')}>
          <h2>{t('Explore', '試す')}</h2>
          <a href={url('/playground')}>{t('Playground', 'プレイグラウンド')}</a>
          <a href={url('/examples')}>{t('Examples', 'サンプル')}</a>
          <a href={url('/benchmarks')}>{t('Benchmarks', 'ベンチマーク')}</a>
          <a href={inLocale(lang === 'ja' ? 'en' : 'ja', route)} lang={lang === 'ja' ? 'en' : 'ja'}>
            {lang === 'ja' ? 'English' : '日本語'}
          </a>
        </nav>
      </div>
    </footer>
  )
}

export function Missing() {
  const { t, url } = useLang()
  return (
    <div className="wrap missing">
      <Layers3 />
      <h1>{t('Page not found', 'ページが見つかりません')}</h1>
      <a className="button primary" href={url('/')}>
        {t('Back to home', 'トップへ戻る')}
        <ArrowRight size={17} />
      </a>
    </div>
  )
}
