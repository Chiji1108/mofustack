import { useMemo, useState } from 'react'
import {
  Braces,
  Check,
  ChevronsUpDown,
  CircleCheck,
  FileCode2,
  FileJson,
  FileType,
  Info,
  RotateCcw,
  TextWrap,
} from 'lucide-react'
import { useLang } from '../ui/lang'
import { CopyButton, Mark, Switches } from '../ui/primitives'
import { names, keys, samples, type Sample } from './catalog'
import type { Answer, RequestData, View } from './engine'
import { useEngine } from './use-engine'
import { CodePanel, DownloadButton, Problem } from './presentation'
import { limits } from './syntax'

const views = ['validate', 'types', 'swift', 'kotlin', 'rust', 'json', 'ir'] as const
const allowed: readonly View[] = [...views, 'cargo']
export interface LabQuery {
  example?: string
  view?: string
  tab?: string
  kind?: string
}
export type WriteQuery = (fields: LabQuery) => void

function init(key: Sample) {
  return { source: String(samples[key].source), input: JSON.stringify(samples[key].value, null, 2), model: '' }
}
type Edit = ReturnType<typeof init>

export function Sandbox({ query, write }: { query: LabQuery; write: WriteQuery }) {
  const { lang, ja, t, url } = useLang()
  const example = keys.find((k) => k === query.example) ?? 'profile'
  const view = allowed.find((k) => k === query.view) ?? 'swift'
  const [drafts, store] = useState<Partial<Record<Sample, Edit>>>({})
  const { source, input, model } = drafts[example] ?? init(example)
  const save = (change: Partial<Edit>) =>
    store((prev) => ({ ...prev, [example]: { ...(prev[example] ?? init(example)), ...change } }))
  const [codecs, setCodecs] = useState(false)
  const [order, setOrder] = useState(false)
  const [wrap, setWrap] = useState(false)
  const [revision, reset] = useState(0)
  const select = (v: View) => write({ view: v })
  const native = view === 'swift' || view === 'rust' || view === 'kotlin' || view === 'cargo'
  const params = useMemo<RequestData>(
    () => ({ source, input, view, lang, codecs, order, model }),
    [source, input, view, lang, codecs, order, model],
  )
  const { answer, busy } = useEngine(params)
  const active = !busy && answer && answer.type !== 'error' ? answer : undefined
  const error = !busy && answer?.type === 'error' ? answer : undefined
  const tabs = {
    ...names,
    validate: t('Validate', '検証'),
    types: t('Types', '型'),
    json: 'JSON Schema',
    ir: 'IR',
    cargo: 'Cargo.toml',
  }
  const modelSelector = active && active.models.length > 1 && (view === 'json' || view === 'validate') && (
    <select
      aria-label={t('Model', 'モデル')}
      value={active.model}
      onChange={(e) => save({ model: e.target.value })}
    >
      {active.models.map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  )
  const theme = view === 'types' ? 'ts' : view === 'ir' || view === 'validate' ? 'json' : view
  const items = active?.type === 'file' ? active : undefined
  const used = source.length > limits.source || (view === 'validate' && input.length > limits.input)
  const title = t('Output', '出力')
  return (
    <div className="sandbox">
      <div className="lab-bar">
        <div className="sample-pick">
          <span>{t('Example', 'サンプル')}</span>
          <label className="select-look">
            <select
              value={example}
              aria-label={t('Example', 'サンプル')}
              onChange={(e) => write({ example: e.target.value })}
            >
              {keys.map((key) => (
                <option key={key} value={key}>
                  {samples[key].title[ja ? 1 : 0]}
                </option>
              ))}
            </select>
            <ChevronsUpDown size={15} />
          </label>
        </div>
        <div className="lab-tools">
          <button
            type="button"
            className="reset"
            onClick={() => {
              save(init(example))
              reset((n) => n + 1)
            }}
          >
            <RotateCcw size={15} />
            {t('Reset', 'リセット')}
          </button>
          <a className="reset" href={url('/docs/api')}>
            <FileCode2 size={15} />
            {t('API reference', 'API 一覧')}
          </a>
        </div>
      </div>
      <div className={'workspace ' + (view === 'validate' ? 'with-input' : '')}>
        <section className="source-column">
          <div className="block-top">
            <span className="filename">
              <Mark lang="typescript" />
              mofu.schema.ts
            </span>
            <div className="flex items-center">
              {active && <DownloadButton name="mofu.schema.ts" value={active.moduleText} />}
              <CopyButton value={source} />
            </div>
          </div>
          <div className="editor-space">
            <CodePanel
              key={example + revision}
              label={t('TypeScript declaration', 'TypeScript 宣言')}
              value={source}
              lang="ts"
              change={(v) => save({ source: v })}
              error={error}
            />
          </div>
          {error && (
            <Problem>
              {error.line > 0 && (
                <span>
                  {t(`Line ${error.line}, column ${error.column}`, `${error.line} 行 ${error.column} 列`)}{' '}
                  ·{' '}
                </span>
              )}
              {error.message}
            </Problem>
          )}
          <div className="source-status">
            {busy ? (
              <span className="progress-dot" />
            ) : error ? (
              <span className="bad-dot" />
            ) : (
              <Check size={15} className="valid" />
            )}
            <span>
              {busy
                ? t('Checking…', '確認中…')
                : error
                  ? t('Check the input', '入力を確認')
                  : t('Schema ready', 'スキーマを確認済み')}
            </span>
            <span className={used ? 'invalid' : ''}>
              TypeScript · {source.split('\n').length} {t('lines', '行')}
            </span>
          </div>
        </section>
        <div className="block-top output-views">
          <Switches
            values={views}
            selected={view === 'cargo' ? 'rust' : view}
            choose={select}
            label={title}
            render={(v) => (
              <>
                {v === 'swift' || v === 'kotlin' || v === 'rust' ? (
                  <Mark lang={v} />
                ) : v === 'types' ? (
                  <FileType size={16} />
                ) : v === 'validate' ? (
                  <CircleCheck size={16} />
                ) : null}
                {tabs[v]}
              </>
            )}
          />
        </div>
        {view === 'validate' && (
          <section className="json-column">
            <div className="block-top input-bar">
              <span className="filename">
                <FileJson size={17} />
                {t('JSON input', 'JSON 入力')}
              </span>
              <div className="flex items-center gap-1">
                {modelSelector}
                <CopyButton value={input} />
              </div>
            </div>
            <div className="editor-space">
              <CodePanel
                key={'i' + example + revision}
                label={t('JSON input', 'JSON 入力')}
                value={input}
                lang="json"
                change={(v) => save({ input: v })}
              />
            </div>
          </section>
        )}
        <section className="output-column" aria-label={title} aria-busy={busy}>
          {view !== 'validate' && (
            <div className="file-tools">
              <div className="flex gap-2 items-center">
                {view === 'rust' || view === 'cargo' ? (
                  <select
                    aria-label={t('Rust file', 'Rust ファイル')}
                    value={view}
                    onChange={(e) => select(e.target.value === 'cargo' ? 'cargo' : 'rust')}
                  >
                    <option value="rust">models.rs</option>
                    <option value="cargo">Cargo.toml</option>
                  </select>
                ) : (
                  <span className="filename">{items?.filename ?? tabs[view]}</span>
                )}
                {modelSelector}
              </div>
              <div className="flex items-center">
                <button
                  type="button"
                  className="icon-btn"
                  title={t('Wrap lines', '行の折り返し')}
                  aria-label={t('Wrap lines', '行の折り返し')}
                  aria-pressed={wrap}
                  onClick={() => setWrap(!wrap)}
                >
                  <TextWrap size={16} />
                </button>
                {items && !busy && (
                  <>
                    <DownloadButton value={items.text} name={items.filename} />
                    <CopyButton value={items.text} />
                  </>
                )}
              </div>
            </div>
          )}
          {error ? (
            <div className="explain">
              <Braces />
              <span>{t('Fix the declaration to see output here.', '宣言を直すと結果が表示されます。')}</span>
            </div>
          ) : items ? (
            <div className="editor-space">
              <CodePanel
                key={view}
                value={items.text}
                label={title + ' · ' + items.filename}
                lang={theme}
                wrap={wrap}
              />
            </div>
          ) : active?.type === 'result' ? (
            <Validation result={active} />
          ) : (
            <div className="explain" role="status">
              <span className="progress-dot" />
              {view === 'types'
                ? t('Loading the TypeScript compiler…', 'TypeScript コンパイラーを読み込んでいます…')
                : t('Preparing the editor…', 'エディターを準備しています…')}
            </div>
          )}
          {native && (
            <div className="gen-options">
              <label>
                <input type="checkbox" checked={codecs} onChange={(e) => setCodecs(e.target.checked)} />
                {t('JSON codecs', 'JSON 変換')}
              </label>
              <label>
                <input type="checkbox" checked={order} onChange={(e) => setOrder(e.target.checked)} />
                {t('Ordering', '並べ替え')}
              </label>
              <a href={url('/docs/generate#options')}>{t('Options', '設定')}</a>
            </div>
          )}
        </section>
      </div>
      <details className="lab-help">
        <summary>
          <Info size={16} />
          {t('What can I write here?', '使える構文と制限')}
        </summary>
        <p>
          {t(
            'Use const declarations, Mofu builders, and references to earlier models. Try type Profile = Infer<typeof Profile> or Input<typeof Profile>. The last model is selected for JSON by default.',
            'const 宣言と Mofu の関数を使えます。先に定義したモデルも参照できます。型は type Profile = Infer<typeof Profile> や Input<typeof Profile> と書けます。JSON の初期選択は最後のモデルです。',
          )}
        </p>
        <p>
          {t(
            'Copy keeps the editor text. Download mofu.schema.ts adds imports and exports for a local project. To keep a helper private, use export const on just the models you need.',
            'コピーするとエディターの内容がそのまま入ります。mofu.schema.ts をダウンロードすると、手元で使えるように import と export を補います。公開したいモデルだけに export const を付けると、他の宣言は非公開になります。',
          )}
        </p>
        <p>
          {t(
            'Try const Age = integer().min(0) in Validate, Types, or JSON Schema. For native code or IR, include the field in a named model such as const User = object({ age: integer().min(0) }).',
            '検証、型、JSON Schema では const Age = integer().min(0) のような値単体も試せます。ネイティブコードや IR を生成する場合は const User = object({ age: integer().min(0) }) のようにモデルを宣言します。',
          )}
        </p>
        <p>
          {t(
            'The editor reads a subset of TypeScript in a local worker. It accepts no functions, custom type annotations, external packages, or arbitrary expressions. Your input stays in this tab. Use the CLI for trusted application code.',
            'ブラウザー内の Worker が TypeScript の宣言部分を読み取ります。関数、型注釈、外部パッケージ、任意の式は使えません。入力値はこのタブでだけ扱います。信頼できるアプリのコードは CLI で扱えます。',
          )}
        </p>
      </details>
    </div>
  )
}

function Validation({ result }: { result: Extract<Answer, { type: 'result' }> }) {
  const { t } = useLang()
  return (
    <div className="validation-pane" aria-live="polite">
      {result.issues.length ? (
        <>
          <div className="result-title invalid">
            {t('Invalid input', '入力エラー')} · {result.issues.length}
          </div>
          {result.issues.slice(0, 40).map((issue, i) => (
            <Problem key={i}>
              <div className="issue-label">
                <code>{JSON.stringify(issue.path)}</code>
                <code>{issue.code}</code>
              </div>
              <p>{issue.message}</p>
            </Problem>
          ))}
          {result.issues.length > 40 && (
            <p>{t('Showing the first 40 issues.', '最初の40件を表示しています。')}</p>
          )}
        </>
      ) : (
        <>
          <div className="result-title valid">
            <CircleCheck size={19} />
            {t('Valid input', '検証に合格')}
          </div>
          {[
            [t('Parsed value', '変換した値'), result.value],
            [t('JSON output', 'JSON 出力'), result.wire],
          ].map(([title, value]) => (
            <div className="result-data" key={title}>
              <div>
                <span>{title}</span>
                <CopyButton value={value!} />
              </div>
              <pre>{value}</pre>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
