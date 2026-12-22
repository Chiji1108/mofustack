import { useState } from 'react'
import { CheckCircle2, RotateCcw, Save, Ticket as TicketIcon } from 'lucide-react'
import { form } from '@mofustack/forms'
import { object, text, integer, decimal, formatIssue, diff } from '@mofustack/schema'
import { useLang } from '../ui/lang'
import { CopyButton } from '../ui/primitives'

const Ticket = object({
  title: text().nonempty(),
  count: integer().min(1).max(50),
  price: decimal(10, 2).min('0'),
})
const TicketForm = form(Ticket)
const Update = Ticket.partial()
const fields = ['title', 'count', 'price'] as const
const base = Ticket.create({ title: 'Print club', count: 12, price: '12.50' })

export function TicketDemo() {
  const { t, lang } = useLang()
  const [editor, show] = useState(() => TicketForm.edit(base))
  const [last, remember] = useState<string>()
  const title = { title: t('Event name', 'イベント名'), count: t('Tickets', '枚数'), price: t('Price', '単価') }
  const result = editor.result
  const patch = result.success ? JSON.stringify(diff(Update, editor.saved!, result.data), null, 2) : undefined
  const ready = editor.status === 'saved'
  const reset = () => {
    show(editor.reset())
    remember(undefined)
  }
  const set = (key: (typeof fields)[number], v: string) => show(editor.set(key, v))
  return (
    <div className="ticket-demo">
      <form
        className="ticket-part"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const next = editor.commit()
          show(next)
          if (next.status === 'saved') remember(patch)
          else {
            const key = fields.find((name) => next.field(name).error)
            if (key) event.currentTarget.querySelector<HTMLInputElement>('#field-' + key)?.focus()
          }
        }}
      >
        <div className="lab-title">
          <TicketIcon size={20} />
          <h2>{t('Edit a ticket', 'チケットを編集')}</h2>
        </div>
        <p>
          {t(
            'Try 0012, then 51. Leave the field to see the error.',
            '枚数に 0012、次に 51 と入力します。欄を離れるとエラーが出ます。',
          )}
        </p>
        <div className="ticket-fields">
          {fields.map((key) => {
            const field = editor.field(key)
            const issue = field.issues[0]
            return (
              <div key={key}>
                <label htmlFor={'field-' + key}>{title[key]}</label>
                <input
                  id={'field-' + key}
                  inputMode={key === 'price' ? 'decimal' : key === 'count' ? 'numeric' : 'text'}
                  autoComplete="off"
                  value={field.value}
                  maxLength={120}
                  aria-invalid={!!field.error}
                  aria-describedby={field.error ? 'issue-' + key : undefined}
                  onChange={(e) => set(key, e.target.value)}
                  onBlur={() => show((prev) => prev.touch(key))}
                />
                {/* Keep buttons still between pointer-down and click when blur reveals the message. */}
                {issue && (
                  <p
                    id={'issue-' + key}
                    className="invalid"
                    role="alert"
                    style={{ visibility: field.error ? 'visible' : 'hidden' }}
                  >
                    {formatIssue(issue, lang)} <code>{issue.code}</code>
                  </p>
                )}
              </div>
            )
          })}
        </div>
        <div className="ticket-presets">
          <span>{t('Try a count', '枚数の例')}</span>
          {['0012', '-', '51', '32'].map((raw) => (
            <button
              key={raw}
              type="button"
              onClick={() => {
                show((prev) => prev.set('count', raw).touch('count'))
              }}
            >
              {raw}
            </button>
          ))}
        </div>
        <div className="actions">
          <button className="button primary" type="submit">
            <Save size={16} />
            {t('Commit', '確定')}
          </button>
          <button className="button secondary" type="button" onClick={reset}>
            <RotateCcw size={15} />
            {t('Reset', 'リセット')}
          </button>
        </div>
        <p role="status" className="save-state">
          {ready ? (
            <span className="valid">
              <CheckCircle2 size={15} />
              {t('Saved in this tab.', 'このタブに保存しました。')}
            </span>
          ) : (
            t('Reset returns to the last confirmed values.', 'リセットすると最後に確定した値に戻ります。')
          )}
        </p>
      </form>
      <section className="ticket-part state-view">
        <div className="lab-title">
          <h2>{t('Form state', 'フォームの状態')}</h2>
          <span className={result.success ? 'state valid' : 'state invalid'}>
            {result.success ? t('Valid', '有効') : t('Invalid', '無効')}
          </span>
        </div>
        <table aria-label={t('Current input and parsed fields', '入力値と検証結果')}>
          <thead>
            <tr>
              <th>{t('Field', '項目')}</th>
              <th>{t('Draft', '入力')}</th>
              <th>{t('Parsed', '検証後')}</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((key) => {
              const f = editor.field(key)
              const checked = TicketForm.fields[key].safeParse(f.value)
              return (
                <tr key={key}>
                  <td>
                    <code>{key}</code>
                    <div className="signals">
                      <span data-on={f.isDirty}>
                        <span className="sr-only">{f.isDirty ? 'true' : 'false'} </span>Dirty
                      </span>
                      <span data-on={f.isTouched}>
                        <span className="sr-only">{f.isTouched ? 'true' : 'false'} </span>Touched
                      </span>
                    </div>
                  </td>
                  <td>
                    <code>{JSON.stringify(f.value)}</code>
                  </td>
                  <td>
                    <code className={checked.success ? '' : 'invalid'}>
                      {checked.success ? JSON.stringify(checked.data) : checked.error.issues[0]?.code}
                    </code>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="state-key">
          {t(
            'Dirty tracks different input. Touched marks a field you left.',
            'Dirty は入力の変化、Touched は欄からフォーカスを外したことを表します。',
          )}
        </p>
        <div className="patch-title">
          {t('Meaningful changes', '意味が変わった項目')}{' '}
          <code>{JSON.stringify(editor.changedFields) ?? '—'}</code>
        </div>
        <div className="result-data">
          <div>
            <span>{ready ? t('Committed patch', '確定した差分') : t('Patch to save', '保存する差分')}</span>
            {patch && <CopyButton value={ready ? (last ?? patch) : patch} />}
          </div>
          <pre>
            {patch
              ? ready
                ? (last ?? patch)
                : patch
              : t('Fix invalid fields to calculate a patch.', '入力を修正すると差分が表示されます。')}
          </pre>
        </div>
        <div className="baseline">
          <span>{t('Saved', '保存済み')}</span>
          <code>{JSON.stringify(editor.saved)}</code>
        </div>
      </section>
    </div>
  )
}
