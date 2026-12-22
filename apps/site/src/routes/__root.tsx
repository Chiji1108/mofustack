import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Header, Footer, Missing } from '../ui/layout'
import { useLang } from '../ui/lang'
import css from '../style.css?url'
import display from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url'
import body from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'light dark' },
    ],
    links: [
      { rel: 'icon', type: 'image/svg+xml', href: '/brand/mark.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ...[display, body].map((href) => ({
        rel: 'preload',
        href,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous' as const,
      })),
      { rel: 'stylesheet', href: css },
    ],
  }),
  shellComponent: Frame,
  notFoundComponent: Missing,
})

const theme = `try{const m=localStorage.getItem('mofu-theme');document.documentElement.dataset.theme=m==='dark'||(!m&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'}catch{}`

function Frame({ children }: { children: ReactNode }) {
  const { lang, t, route } = useLang()
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        <HeadContent />
      </head>
      <body>
        <a href="#main" className="skip">
          {t('Skip to content', '本文へ移動')}
        </a>
        <Header />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        {!route.startsWith('/docs') && route !== '/playground' && <Footer />}
        <Scripts />
      </body>
    </html>
  )
}
