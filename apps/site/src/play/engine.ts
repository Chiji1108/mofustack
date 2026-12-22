import { json, formatIssue, type Schema, type Issue } from '@mofustack/schema'
import { toIR } from '@mofustack/schema/ir'
import { emit, type TemplateReader } from '@mofustack/cli/emit'
import { declarations, DeclarationError } from './declarations.ts'
import { config, nativeFiles, type Native } from './catalog.ts'
import { limits } from './syntax.ts'
import { localize, type Locale } from '../locale.ts'

export type View = Native | 'json' | 'ir' | 'validate' | 'types' | 'cargo'
export interface RequestData {
  source: string
  lang: Locale
  view: View
  model: string
  input: string
  codecs: boolean
  order: boolean
}
interface Info {
  models: string[]
  model: string
  imports: string
  moduleText: string
}
export type Diagnosis = { type: 'error'; message: string; line: number; column: number }
export type Answer =
  | Diagnosis
  | (Info &
      (
        | { type: 'file'; filename: string; text: string }
        | { type: 'types'; clean: string; names: string[] }
        | { type: 'result'; value: string; wire: string; issues: Issue[] }
      ))

function display(value: unknown, depth = 0): string {
  if (typeof value === 'bigint') return value + 'n'
  if (value instanceof Uint8Array) return `Uint8Array.from([${value.join(', ')}])`
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)
  const list = Array.isArray(value)
  const [open, end] = list ? ['[', ']'] : ['{', '}']
  const rows = Object.entries(value)
  if (!rows.length) return open + end
  const body = rows
    .map(([k, v]) => '  '.repeat(depth + 1) + (list ? '' : JSON.stringify(k) + ': ') + display(v, depth + 1))
    .join(',\n')
  return open + '\n' + body + '\n' + '  '.repeat(depth) + end
}

export function run(request: RequestData, template: TemplateReader): Answer {
  const { source, lang, view, input, codecs, order } = request
  const { t } = localize(lang)
  try {
    const { values, clean, prefix, moduleText } = declarations(source, lang)
    // Scalar validators have no standalone native model. The JSON and TS views still work.
    const models = Object.keys(values).filter((key) => 'output' in values[key]!)
    if (!models.length)
      throw new Error(
        t(
          'Include the schema that the form or field belongs to.',
          'フォームや項目の元になるスキーマも宣言してください。',
        ),
      )
    const model = models.includes(request.model) ? request.model : models.at(-1)!
    const info = { models, model, imports: prefix, moduleText }
    if (view === 'types') return { ...info, type: 'types', clean, names: Object.keys(values) }
    if (view === 'validate') {
      if (input.length > limits.input)
        throw new Error(t('Use up to 32,768 characters of JSON.', 'JSON は32,768文字以内にしてください。'))
      const wire = json(values[model] as Schema<unknown>)
      const result = wire.safeParse(input)
      if (!result.success)
        return {
          ...info,
          type: 'result',
          value: '',
          wire: '',
          issues: result.error.issues.map((issue) => ({ ...issue, message: formatIssue(issue, lang) })),
        }
      return {
        ...info,
        type: 'result',
        value: display(result.data),
        wire: JSON.stringify(wire.encode(result.data), null, 2),
        issues: [],
      }
    }
    let ir
    try {
      ir = toIR(values)
    } catch (error) {
      if (view !== 'json') throw error
      const wire = json(values[model] as Schema<unknown>)
      const text = JSON.stringify(wire.schema.input(), null, 2) + '\n'
      if (text.length > limits.file)
        throw new Error(
          t('The output is too large. Use a smaller example.', '出力が大きすぎます。宣言を短くしてください。'),
        )
      return { ...info, type: 'file', filename: model + '.schema.json', text }
    }
    const target = view === 'cargo' ? 'rust' : view === 'json' ? 'json-schema' : view
    const result = emit(ir, target === 'ir' ? [] : [target], { ...config, codecs, ordering: order }, template)
    const filename =
      view === 'json'
        ? model + '.schema.json'
        : view === 'ir'
          ? 'schema.ir.json'
          : view === 'cargo'
            ? 'Cargo.toml'
            : nativeFiles[view]
    const text = result.get(filename)
    if (!text || text.length > limits.file)
      throw new Error(
        t('The output is too large. Use a smaller example.', '出力が大きすぎます。宣言を短くしてください。'),
      )
    return { ...info, type: 'file', filename, text }
  } catch (error) {
    const location =
      error instanceof SyntaxError && 'loc' in error ? (error.loc as { line: number; column: number }) : null
    return {
      type: 'error',
      message: error instanceof Error ? error.message : t('Check the declaration.', '宣言を確認してください。'),
      line: error instanceof DeclarationError ? error.line : (location?.line ?? 0),
      column: error instanceof DeclarationError ? error.column : location ? location.column + 1 : 0,
    }
  }
}
