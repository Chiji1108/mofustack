import type { Text } from './locale.ts'

export function sections(t: Text) {
  return [
    { title: t('Get started', 'はじめに'), docs: ['index', 'start'] },
    { title: 'Mofu Schema', docs: ['schema', 'validation', 'models', 'values', 'text', 'json', 'updates'] },
    { title: 'Mofu Forms', docs: ['forms', 'form-state'] },
    { title: t('Code generation', 'コード生成'), docs: ['generate', 'swift', 'kotlin', 'rust'] },
    { title: t('Reference', 'リファレンス'), docs: ['api', 'errors', 'types', 'ir'] },
  ]
}

export const docPath = (id: string) => (id === 'index' ? '/docs' : '/docs/' + id)
export interface DocEntry {
  id: string
  title: string
  description: string
  path: string
}
export interface CodeSample {
  lang: string
  html: string
  code: string
}
export type Block = { html: string } | { panes: CodeSample[] }
export interface DocData {
  blocks: Block[]
  toc: { title: string; url: string; depth: number }[]
}
export interface SearchResult {
  title: string
  href: string
  group: string
  text: string
}
