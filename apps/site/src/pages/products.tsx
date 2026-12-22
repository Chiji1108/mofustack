import { useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Braces,
  PanelsTopLeft,
  Play,
  CodeXml,
  FileInput,
  CircleCheck,
  CircleAlert,
  TextCursorInput,
  Fingerprint,
  GitCompareArrows,
  Layers,
  Undo2,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { date, decimal, emoji, integer, object, formatIssue } from '@mofustack/schema'
import { form } from '@mofustack/forms'
import { useLang } from '../ui/lang'
import { Mark, CopyButton, Switches } from '../ui/primitives'
import recipes from '../generated/recipes.json'
import './products.css'

const fields = {
  price: { schema: decimal(10, 2), call: 'decimal(10, 2)', values: ['12.5', '1.005', '0', '99999999.99'] },
  avatar: { schema: emoji(), call: 'emoji()', values: ['👨‍👩‍👧‍👦', '🇯🇵', '🐾🐾', '❤️', '❤'] },
  date: { schema: date(), call: 'date()', values: ['2028-02-29', '2027-02-29', '2028-04-31'] },
}
type Field = keyof typeof fields
const fieldKeys = Object.keys(fields) as Field[]
function Choices({ values, choose }: { values: readonly string[]; choose: (v: string) => void }) {
  const { t } = useLang()
  return (
    <div className="quick-choices">
      <span>{t('Try', '入力例')}</span>
      {values.map((v) => (
        <button key={v} type="button" onClick={() => choose(v)}>
          {v}
        </button>
      ))}
    </div>
  )
}

function LiveSchema() {
  const { t, lang } = useLang()
  const [key, pick] = useState<Field>('price')
  const [drafts, remember] = useState<Partial<Record<Field, string>>>({})
  const field = fields[key]
  const raw = drafts[key] ?? field.values[0]!
  const update = (v: string) => remember({ ...drafts, [key]: v })
  const result = field.schema.safeParse(raw)
  const labels = { price: t('Price', '金額'), avatar: t('Avatar', 'アバター'), date: t('Date', '日付') }
  return (
    <>
      <Switches
        label={t('Field', '項目')}
        values={fieldKeys}
        choose={pick}
        selected={key}
        render={(v) => labels[v]}
      />
      <div className="live-entry">
        <label>
          <code>{field.call}</code>
          <input
            aria-label={labels[key]}
            maxLength={110}
            autoComplete="off"
            value={raw}
            spellCheck={false}
            onChange={(e) => update(e.target.value)}
            aria-invalid={!result.success}
          />
        </label>
        <Choices values={field.values} choose={update} />
      </div>
      <div className="live-bottom" role="status">
        {result.success ? (
          <>
            <span className="valid">
              <CircleCheck size={18} />
              {t('Parsed value', '検証後の値')}
            </span>
            <code>{JSON.stringify(result.data)}</code>
          </>
        ) : (
          <div className="invalid">
            <span>
              <CircleAlert size={18} />
              <code>{result.error.issues[0]!.code}</code>
            </span>
            <p>{formatIssue(result.error.issues[0]!, lang)}</p>
          </div>
        )}
      </div>
    </>
  )
}

const Order = object({ tickets: integer().min(1).max(50) })
const OrderForm = form(Order)
function LiveForms() {
  const { t, lang } = useLang()
  const [state, set] = useState(() => OrderForm.edit(Order.create({ tickets: 12 })).set('tickets', '0012'))
  const field = state.field('tickets')
  const update = (v: string) => set((prev) => prev.set('tickets', v))
  const issue = field.issues[0]
  return (
    <>
      <div className="live-entry">
        <label>
          {t('Tickets', 'チケット枚数')}
          <input
            inputMode="numeric"
            maxLength={40}
            value={field.value}
            onChange={(e) => update(e.target.value)}
            onBlur={() => set((prev) => prev.touch('tickets'))}
            autoComplete="off"
            aria-invalid={!!issue}
          />
        </label>
        <Choices values={['0012', '-', '51', '32']} choose={update} />
        <dl className="quick-fields" aria-live="polite">
          <div>
            <dt>{t('Draft', '入力中')}</dt>
            <dd>
              <code>{JSON.stringify(field.value)}</code>
            </dd>
          </div>
          <div>
            <dt>{t('Saved', '保存済み')}</dt>
            <dd>
              <code>{state.saved?.tickets}</code>
            </dd>
          </div>
          <div>
            <dt>{t('Changed fields', '意味が変わった項目')}</dt>
            <dd>
              <code>{JSON.stringify(state.changedFields) ?? '—'}</code>
            </dd>
          </div>
        </dl>
      </div>
      <div className="live-bottom">
        <div role="status">
          {issue ? (
            <p className="invalid">{formatIssue(issue, lang)}</p>
          ) : (
            <span className="valid">
              <CircleCheck size={16} />
              {state.status === 'saved'
                ? t('Saved in this demo', 'この画面で保存済み')
                : !state.isDirty
                  ? t('No edits', '編集なし')
                  : state.changedFields?.length
                    ? t('Ready to save', '保存する変更あり')
                    : t('Dirty, same value', '入力は変化、値は同じ')}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Reset', 'リセット')}
            title={t('Reset', 'リセット')}
            onClick={() => set((prev) => prev.reset())}
          >
            <Undo2 size={17} />
          </button>
          <button
            type="button"
            className="button primary small"
            disabled={!!issue}
            onClick={() => set((prev) => prev.commit())}
          >
            <Check size={15} />
            {t('Save', '保存')}
          </button>
        </div>
      </div>
    </>
  )
}

type Product = 'schema' | 'forms'
type Point = [LucideIcon, string, string, string]
function Points({ points }: { points: Point[] }) {
  const { url } = useLang()
  return (
    <div className="wrap points">
      {points.map(([Icon, title, description, to]) => (
        <a key={to} href={url(to)}>
          <Icon size={24} />
          <h2>
            {title}
            <ArrowUpRight size={17} />
          </h2>
          <p>{description}</p>
        </a>
      ))}
    </div>
  )
}
function Overview({
  kind,
  heading,
  details,
  points,
  children,
  closer,
  body,
  link,
}: {
  kind: Product
  heading: ReactNode
  details: string
  points: Point[]
  children: ReactNode
  closer: string
  body: string
  link: [string, string]
}) {
  const { url, t } = useLang()
  const schema = kind === 'schema'
  const Icon = schema ? Braces : PanelsTopLeft
  const code = recipes[kind]
  return (
    <div className={'product-page ' + kind + '-page'}>
      <div className="product-intro">
        <section className="wrap pitch">
          <div className="pitch-text">
            <div className="product-kicker">
              <Icon size={23} />
              {schema ? 'Mofu Schema' : 'Mofu Forms'}
            </div>
            <h1 className="display">{heading}</h1>
            <p>{details}</p>
            <div className="actions">
              <a className="button primary" href={url('/docs/' + kind)}>
                {schema ? t('Read the guide', 'ガイドを読む') : t('Build a form', 'フォームを作る')}
                <ArrowRight size={17} />
              </a>
              <a
                className="button secondary"
                href={url(schema ? '/playground?example=invoice&view=validate' : '/playground?tab=forms')}
              >
                <Play size={15} />
                {t('Playground', 'プレイグラウンド')}
              </a>
            </div>
          </div>
          <div className="product-preview">
            <div className="peeker" aria-hidden="true">
              <span>✦</span>
              <img width="468" height="468" src={schema ? '/brand/lean.webp' : '/brand/wink.webp'} alt="" />
              <span>✦</span>
            </div>
            <div className="live-window">{children}</div>
          </div>
        </section>
      </div>
      <Points points={points} />
      <section className="wrap section product-code">
        <div>
          <div className="eyebrow">TypeScript</div>
          <h2>{closer}</h2>
          <p>{body}</p>
          <a className="inline-link" href={url(link[1])}>
            {link[0]}
            <ArrowRight size={16} />
          </a>
        </div>
        <div className="recipe">
          <div className="demo-head">
            <span className="file-label">
              <Mark lang="typescript" />
              {schema ? 'invoice.ts' : 'order.ts'}
            </span>
            <CopyButton value={code.code} />
          </div>
          <div
            className="recipe-code"
            role="region"
            aria-label={schema ? 'invoice.ts' : 'order.ts'}
            tabIndex={0}
            dangerouslySetInnerHTML={{ __html: code.html }}
          />
        </div>
      </section>
    </div>
  )
}

export function SchemaPage() {
  const { t, ja } = useLang()
  return (
    <Overview
      kind="schema"
      heading={
        ja ? (
          <>
            どの端末でも、
            <br />
            <em>同じルール。</em>
          </>
        ) : (
          <>
            One rule.
            <br />
            <em>Every client.</em>
          </>
        )
      }
      details={t(
        'Write the rules once in TypeScript. Validate individual fields, parse JSON, and generate native models that agree on what to accept.',
        'TypeScript でルールを一度宣言。項目だけの検証も、JSON の変換も、Swift・Kotlin・Rust で使うモデルの生成もできます。',
      )}
      points={[
        [
          FileInput,
          t('Infer both sides', '入出力を推論'),
          t(
            'Accept a missing field, supply a default, and see the difference in the input and output types.',
            '省略できる入力と、既定値を補った出力を別々の型として推論します。',
          ),
          '/playground?view=types',
        ],
        [
          Fingerprint,
          t('Keep every digit', '桁と精度を保つ'),
          t(
            'Send a 64-bit ID, a price, or a timestamp with nanoseconds. Choose how to round when a destination needs fewer digits.',
            '64ビットの ID、金額、ナノ秒までの日時を保持。精度を落とす必要があるときは、丸め方を選べます。',
          ),
          '/docs/values',
        ],
        [
          CodeXml,
          t('Use native models', '各言語のモデルを使う'),
          t(
            'Create Swift structs, Kotlin data classes, and Rust structs. Check an edit before saving, without a JSON step.',
            '生成した Swift・Kotlin・Rust のモデルは、JSON を介さずに作成、編集、検証できます。',
          ),
          '/docs/generate',
        ],
      ]}
      closer={t('An invoice that keeps every cent.', '金額の端数までそのまま。')}
      body={t(
        'The ID travels as text in JSON. The decoded model gives you a bigint and an amount with exactly two decimal places.',
        'JSON では ID を文字列で受け渡します。復元すると ID は bigint に、金額は小数点以下2桁の値になります。',
      )}
      link={[t('Read about JSON conversion', 'JSON 変換を読む'), '/docs/json']}
    >
      <LiveSchema />
    </Overview>
  )
}

export function FormsPage() {
  const { t, ja } = useLang()
  return (
    <Overview
      kind="forms"
      heading={
        ja ? (
          <>
            入力は自由に。
            <br />
            <em>保存は正確に。</em>
          </>
        ) : (
          <>
            Keep the draft.
            <br />
            <em>Save the value.</em>
          </>
        )
      }
      details={t(
        'Let people finish typing. Mofu Forms keeps partial input, reports errors when you choose, and tracks what actually changed.',
        '入力途中の文字をそのまま残し、エラーを表示するタイミングを選べます。保存するのは、値の意味が変わった項目だけです。',
      )}
      points={[
        [
          TextCursorInput,
          t('Make room for a minus sign', '入力の途中も保つ'),
          t(
            'Keep “-” in a numeric field. Show the issue immediately, on blur, or after an attempted save.',
            '数値欄に「-」とだけ入力しても消えません。エラーは入力中、欄を離れたとき、保存時に表示できます。',
          ),
          '/docs/form-state#edit',
        ],
        [
          GitCompareArrows,
          t('Send smaller updates', '変更した項目だけ送る'),
          t(
            'Typing 0012 changes the text. If the saved value was 12, there is nothing to send.',
            '12 を 0012 と書き直しても、値が同じなら保存する差分は空のままです。',
          ),
          '/docs/form-state#dirty',
        ],
        [
          Layers,
          t('Bring your own UI', '今の UI に組み込む'),
          t(
            'Use Standard Schema on the web or bind a generated draft to native controls. Forms depends only on Mofu Schema.',
            'Web では Standard Schema に対応。ネイティブでは生成した下書きを画面に結び付けます。依存は Mofu Schema だけです。',
          ),
          '/docs/generate',
        ],
      ]}
      closer={t('What changed since the last save?', '前回の保存から何が変わった？')}
      body={t(
        'Start from a saved model. Keep each keystroke in the draft, then commit a validated value. Your application decides where to store it.',
        '保存済みのモデルから編集を始めます。入力は下書きに残し、検証した値を確定します。保存先はアプリ側で自由に選べます。',
      )}
      link={[t('Handle edits while saving', '保存中の編集を扱う'), '/docs/form-state#save']}
    >
      <LiveForms />
    </Overview>
  )
}
