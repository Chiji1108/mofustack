import { notFound } from '@tanstack/react-router'
import { origin, pages } from './pages'
import { inLocale, locales, localeOf, localize, routeOf } from './locale'
import docs from './generated/docs.json'

export function publication(path: string) {
  const lang = localeOf(path)
  const { t } = localize(lang)
  const list = pages(t)
  const route = routeOf(path)
  const doc = docs[lang].find((row) => row.path === path)
  const current = doc ?? (Object.hasOwn(list, route) ? list[route as keyof typeof list] : undefined)
  if (!current) throw notFound()
  return { ...current, doc, route, lang }
}

export function metaFor(path: string) {
  const { doc, title: label, description, route, lang } = publication(path)
  const title = route === '/' ? label : label + (doc ? ' · MofuStack Docs' : ' · MofuStack')
  const canonical = origin + inLocale(lang, route)
  const social = origin + (lang === 'ja' ? '/og-ja.png' : '/og.png')
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: doc ? 'article' : 'website' },
      { property: 'og:site_name', content: 'MofuStack' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical },
      { property: 'og:locale', content: lang === 'ja' ? 'ja_JP' : 'en_US' },
      { property: 'og:image', content: social },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'MofuStack' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: social },
    ],
    links: [
      { rel: 'canonical', href: canonical },
      ...locales.map((l) => ({ rel: 'alternate', hrefLang: l, href: origin + inLocale(l, route) })),
      { rel: 'alternate', hrefLang: 'x-default', href: origin + route },
      ...(doc
        ? [
            {
              rel: 'alternate',
              type: 'text/markdown',
              href: origin + inLocale(lang, '/docs/' + doc.id + '.md'),
            },
          ]
        : []),
    ],
  }
}
