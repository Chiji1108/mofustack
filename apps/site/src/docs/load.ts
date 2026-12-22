import { notFound } from '@tanstack/react-router'
import { publication } from '../meta'
import { inLocale } from '../locale'
import type { DocData } from '../guide'

const contents = import.meta.glob<DocData>('../generated/docs/*.json', { import: 'default' })

export async function loadDoc(lang: string | undefined, slug: string | undefined) {
  if (lang !== 'en' && lang !== 'ja' && lang !== undefined) throw notFound()
  if (lang === 'en') throw notFound()
  const locale = lang ?? 'en'
  const path = inLocale(locale, slug ? '/docs/' + slug : '/docs')
  const { doc } = publication(path)
  if (!doc) throw notFound()
  const load = contents['../generated/docs/' + locale + '-' + doc.id + '.json']
  if (!load) throw notFound()
  return { doc, content: await load() }
}
