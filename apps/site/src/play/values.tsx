import { useState, type ReactNode } from 'react'
import {
  decimal,
  instant,
  uint64,
  int64,
  time,
  emoji,
  text,
  uuid,
  json,
  sameValue,
  formatIssue,
  epochNanoseconds,
  toDate,
  toSafeNumber,
  unscaled,
  roundDecimal,
  type RoundingMode,
  type Issue,
} from '@mofustack/schema'
import { ArrowRight, CheckCircle2, Equal, EqualNot } from 'lucide-react'
import { useLang } from '../ui/lang'
import { Switches } from '../ui/primitives'
import { Problem, Try } from './presentation'

const values = ['decimal', 'integer', 'instant', 'emoji', 'equality'] as const
export type Kind = (typeof values)[number]
const examples = {
  decimal: ['9007199254740993.50', '1.005', '12.500', '-0'],
  integer: ['18446744073709551615', '9007199254740991', '-9223372036854775808', '18446744073709551616'],
  instant: ['2028-03-01T08:00:00.123456789+09:00', '1969-12-31T23:59:59.999999999Z', '2028-03-01T08:00:00Z'],
  emoji: ['👨‍👩‍👧‍👦', '🐾', '🇯🇵', '👍🏻', '1️⃣', '❤️', '❤', '🐾🐾', '🏻', 'Mofu'],
  equality: [],
} as const
const pairs = {
  time: ['09:00', '09:00:00'],
  decimal: ['1.00', '1.0'],
  instant: ['2028-02-29T23:00:00Z', '2028-03-01T08:00:00+09:00'],
  uuid: ['DCB5F442-705A-4EAA-9786-E18F08344AB9', 'dcb5f442-705a-4eaa-9786-e18f08344ab9'],
  text: ['é', 'e\u0301'],
} as const
const amount = decimal(24, 2)
const stamps = instant()

function Item({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="calc-item">
      <dt>{title}</dt>
      <dd>
        <code>{children}</code>
      </dd>
    </div>
  )
}

function Failure({ issue }: { issue: Issue }) {
  const { lang } = useLang()
  return (
    <Problem>
      <code>{issue.code}</code>
      <p>{formatIssue(issue, lang)}</p>
    </Problem>
  )
}

function DecimalResult({ raw }: { raw: string }) {
  const { t } = useLang()
  const [round, choose] = useState<RoundingMode>()
  const checked = amount.safeParse(raw)
  let explicit: string | undefined
  try {
    if (round) explicit = roundDecimal(raw, amount, round)
  } catch {
    /* The strict validation issue remains visible. */
  }
  return (
    <>
      {checked.success ? (
        <dl>
          <Item title={t('Fixed-scale value', '固定小数')}>{checked.data}</Item>
          <Item title={t('Integer coefficient', '整数係数')}>{String(unscaled(checked.data))}n</Item>
          <Item title="JSON">{json(amount).stringify(checked.data)}</Item>
        </dl>
      ) : (
        <Failure issue={checked.error.issues[0]!} />
      )}
      <div className="calculation">
        <p>{t('Round explicitly', '丸めを指定')}</p>
        <div className="try">
          {(['halfEven', 'halfAway', 'truncate'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={round === k}
              onClick={() => choose(k === round ? undefined : k)}
            >
              {k}
            </button>
          ))}
        </div>
        {round && <code>{explicit ?? t('Outside the supported precision', '精度の範囲外です')}</code>}
      </div>
    </>
  )
}

function IntegerResult({ raw, signed }: { raw: string; signed: boolean }) {
  const { t } = useLang()
  const wire = json(signed ? int64() : uint64())
  const result = wire.safeDecode(raw)
  if (!result.success) return <Failure issue={result.error.issues[0]!} />
  const value = result.data
  let exact: string
  try {
    exact = String(toSafeNumber(value))
  } catch {
    exact = t('RangeError · outside the safe range', 'RangeError · 安全整数の範囲外')
  }
  return (
    <dl>
      <Item title="TypeScript">{value.toString()}n</Item>
      <Item title="JSON">{wire.stringify(value)}</Item>
      <Item title="toSafeNumber">{exact}</Item>
    </dl>
  )
}

function InstantResult({ raw }: { raw: string }) {
  const { t } = useLang()
  const [floor, choose] = useState(false)
  const result = stamps.safeParse(raw)
  if (!result.success) return <Failure issue={result.error.issues[0]!} />
  let display: string
  try {
    display = toDate(result.data, floor ? { precision: 'floor' } : undefined).toISOString()
  } catch {
    display = t('RangeError · would drop digits', 'RangeError · 精度が失われます')
  }
  return (
    <>
      <dl>
        <Item title="UTC">{result.data}</Item>
        <Item title={t('Unix nanoseconds', 'Unix ナノ秒')}>{epochNanoseconds(result.data).toString()}</Item>
        <Item title="JavaScript Date">{display}</Item>
      </dl>
      <label className="toggle-flag">
        <input type="checkbox" checked={floor} onChange={(e) => choose(e.target.checked)} />
        {t('Allow flooring to milliseconds', 'ミリ秒未満の切り捨てを許可')}
      </label>
    </>
  )
}

function scalars(value: string) {
  return Array.from(value, (c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(
    ' ',
  )
}

function EmojiResult({ raw, relaxed }: { raw: string; relaxed: boolean }) {
  const { t } = useLang()
  const result = emoji({ allowUnqualified: relaxed }).safeParse(raw)
  return (
    <>
      {result.success ? (
        <p className="valid flex items-center gap-2">
          <CheckCircle2 size={17} />
          {t('One emoji', '絵文字1個')}
        </p>
      ) : (
        <Failure issue={result.error.issues[0]!} />
      )}
      <dl>
        <Item title={t('Unicode scalars', 'Unicode スカラー列')}>{scalars(raw) || '—'}</Item>
        <Item title={t('Number of scalars', 'スカラー数')}>{Array.from(raw).length}</Item>
        {result.success && (
          <Item title={t('Saved spelling', '保存する表記')}>{JSON.stringify(result.data)}</Item>
        )}
      </dl>
    </>
  )
}

function Equality() {
  const { t } = useLang()
  const kinds = { time: time(), decimal: amount, instant: stamps, uuid: uuid(), text: text() }
  type Key = keyof typeof pairs
  const [key, select] = useState<Key>('time')
  const [a, first] = useState<string>(pairs.time[0])
  const [b, second] = useState<string>(pairs.time[1])
  const schema = kinds[key]
  const issues = [...schema.validate(a), ...schema.validate(b)]
  const equal = issues.length === 0 && sameValue(schema, a, b)
  const Icon = equal ? Equal : EqualNot
  return (
    <>
      <div className="ticket-part value-fields">
        <label>
          {t('Compare as', '比較する型')}
          <select
            value={key}
            onChange={(e) => {
              const name = e.target.value as Key
              select(name)
              first(pairs[name][0])
              second(pairs[name][1])
            }}
          >
            {(Object.keys(pairs) as Key[]).map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Original', '元の値')}
          <input maxLength={100} value={a} onChange={(e) => first(e.target.value)} />
        </label>
        <label>
          {t('Edited', '編集後')}
          <input maxLength={100} value={b} onChange={(e) => second(e.target.value)} />
        </label>
      </div>
      <div className="ticket-part value-output" role="status">
        {issues[0] ? (
          <Failure issue={issues[0]} />
        ) : (
          <>
            <div className="lab-title">
              <Icon size={21} />
              <h2>{equal ? t('Same meaning', '意味は同じ') : t('Different values', '異なる値')}</h2>
            </div>
            <dl>
              <Item title="sameValue">{String(equal)}</Item>
              <Item title={t('Same input text', '同じ文字列')}>{String(a === b)}</Item>
              {key === 'text' && (
                <Item title="Unicode">
                  {scalars(a)}
                  <br />
                  {scalars(b)}
                </Item>
              )}
            </dl>
          </>
        )}
      </div>
    </>
  )
}

export function Values({ selected, change }: { selected?: string; change: (v: Kind) => void }) {
  const { t, url } = useLang()
  const kind = values.find((v) => v === selected) ?? 'decimal'
  const [edited, set] = useState<Partial<Record<Kind, string>>>({})
  const [relaxed, allow] = useState(false)
  const [signed, sign] = useState(false)
  const raw = edited[kind] ?? examples[kind][0] ?? ''
  const update = (v: string) => set((prev) => ({ ...prev, [kind]: v }))
  const names = {
    decimal: 'Decimal',
    integer: t('64-bit IDs', '64ビット ID'),
    instant: t('Instant', '時点'),
    emoji: t('Emoji', '絵文字'),
    equality: t('Equality', '同値性'),
  }
  const descriptions = {
    decimal: t(
      'Enter a decimal string. Try 1.005 to see why the third digit needs a rounding decision.',
      '金額を文字列で入力します。1.005 では小数第3位の丸め方を選べます。',
    ),
    integer: t(
      'Enter a decimal integer string, as it appears in JSON. The signed and unsigned ranges differ.',
      'JSON に書く十進整数の文字列を入力します。符号の有無で範囲が変わります。',
    ),
    instant: t(
      'Enter a timestamp with a UTC offset. All nine fractional digits can survive a round trip.',
      '時差付きの日時を入力します。小数秒を9桁まで保持できます。',
    ),
    emoji: t(
      'Check one Unicode Emoji 18.0 sequence. Some accepted sequences contain several characters.',
      'Unicode Emoji 18.0 の絵文字1個を調べます。複数の文字からなる絵文字もあります。',
    ),
  }
  const call =
    kind === 'decimal'
      ? 'decimal(24, 2)'
      : kind === 'integer'
        ? signed
          ? 'int64()'
          : 'uint64()'
        : kind === 'instant'
          ? 'instant()'
          : relaxed
            ? 'emoji({ allowUnqualified: true })'
            : 'emoji()'
  return (
    <div className="values">
      <Switches
        label={t('Value type', '値の型')}
        values={values}
        selected={kind}
        choose={change}
        render={(v) => names[v]}
      />
      <div className="ticket-demo">
        {kind === 'equality' ? (
          <Equality />
        ) : (
          <>
            <div className="ticket-part value-fields">
              <h2>
                <code>{call}</code>
              </h2>
              <p>{descriptions[kind]}</p>
              <label>
                {t('Input', '入力')}
                <input
                  value={raw}
                  onChange={(e) => update(e.target.value)}
                  maxLength={256}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              {kind === 'integer' && (
                <label className="toggle-flag">
                  <input type="checkbox" checked={signed} onChange={(e) => sign(e.target.checked)} />
                  {t('Signed integer', '符号付き整数')}
                </label>
              )}
              {kind === 'emoji' && (
                <label className="toggle-flag">
                  <input type="checkbox" checked={relaxed} onChange={(e) => allow(e.target.checked)} />
                  allowUnqualified
                </label>
              )}
              <Try choices={examples[kind]} choose={update} />
            </div>
            <section className="ticket-part value-output" role="status" aria-label={t('Result', '結果')}>
              {kind === 'decimal' ? (
                <DecimalResult raw={raw} />
              ) : kind === 'integer' ? (
                <IntegerResult raw={raw} signed={signed} />
              ) : kind === 'instant' ? (
                <InstantResult raw={raw} />
              ) : (
                <EmojiResult raw={raw} relaxed={relaxed} />
              )}
            </section>
          </>
        )}
      </div>
      <a
        href={url(
          kind === 'emoji' ? '/docs/text' : kind === 'equality' ? '/docs/types#equality' : '/docs/values',
        )}
        className="inline-link"
      >
        {t('Read the rules', '仕様を読む')}
        <ArrowRight size={15} />
      </a>
    </div>
  )
}
