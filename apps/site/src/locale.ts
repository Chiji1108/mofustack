export const locales = ['en', 'ja'] as const
export type Locale = (typeof locales)[number]

export function localeOf(path: string): Locale {
  return path === '/ja' || path.startsWith('/ja/') ? 'ja' : 'en'
}

export const inLocale = (lang: Locale, path = '/') =>
  lang === 'ja' ? (path === '/' ? '/ja' : '/ja' + path) : path

export function routeOf(path: string) {
  return (localeOf(path) === 'ja' ? path.slice(3) : path).replace(/\/+$/, '') || '/'
}

export function localize(lang: Locale) {
  return {
    lang,
    ja: lang === 'ja',
    t: (en: string, ja: string) => (lang === 'ja' ? ja : en),
    url: (path = '/') => inLocale(lang, path),
  }
}
export type Text = ReturnType<typeof localize>['t']
