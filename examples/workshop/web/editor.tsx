import { useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { formatIssue, type Locale } from '@mofustack/schema'
import { Event, EventForm } from '../mofu.forms.ts'
import { Mark, Poster } from './poster.tsx'

const initial = Event.create({
  title: 'Woodblock Printing', email: 'studio@example.org', capacity: 12,
  startsOn: '2028-03-12', endsOn: '2028-03-14',
})

const copy = {
  en: {
    edit: 'Edit workshop', title: 'Workshop title', email: 'Contact email', capacity: 'Seats',
    startsOn: 'Start date', endsOn: 'End date', reset: 'Discard', save: 'Save changes',
    saved: 'Changes saved', pending: 'Unsaved changes', heading: 'Workshops',
    order: 'Choose the start date or a later date.', unsaved: 'Check the highlighted fields.',
  },
  ja: {
    edit: 'ワークショップの編集', title: 'タイトル', email: '連絡先メール', capacity: '定員',
    startsOn: '開始日', endsOn: '終了日', reset: '元に戻す', save: '変更を保存',
    saved: '保存しました', pending: '未保存の変更', heading: 'ワークショップ',
    order: '終了日は開始日以降を選んでください。', unsaved: '入力内容を確認してください。',
  },
}

type Key = keyof EventForm

function Editor() {
  const [locale, setLocale] = useState<Locale>('en')
  const [editor, setEditor] = useState(() => EventForm.edit(initial))
  const { draft, status, isDirty } = editor
  const t = copy[locale]

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = editor.commit()
    setEditor(next)
    const key = next.issues[0]?.path[0]
    if (typeof key === 'string') document.getElementById(key)?.focus()
  }

  function error(key: Key) {
    const issue = editor.field(key).issues[0]
    if (!issue) return
    return issue.code === 'compare.gte' ? t.order : formatIssue(issue, locale)
  }

  function input(key: Key, type = 'text') {
    const hint = error(key)
    return <div className={'field ' + key}>
      <label htmlFor={key}>{t[key]}
        {key === 'title' && <small>{Array.from(draft.title).length} / {Event.shape.title.rule.maxLength}</small>}
      </label>
      <input id={key} name={key} type={type} required value={draft[key]}
        inputMode={key === 'capacity' ? 'numeric' : undefined}
        autoComplete={key === 'email' ? 'email' : 'off'}
        aria-invalid={!!hint} aria-describedby={hint ? key + '-error' : undefined}
        onChange={e => setEditor(editor.set(key, e.currentTarget.value))}/>
      {hint && <span className="error" id={key + '-error'}>{hint}</span>}
    </div>
  }

  return <div lang={locale}>
    <header>
      <div className="brand"><Mark />Print Club<span>{t.heading}</span></div>
      <div className="language">
        {(['en', 'ja'] as const).map(code => <button type="button" key={code} lang={code}
          aria-pressed={locale === code} onClick={() => {
            setLocale(code)
            document.documentElement.lang = code
            document.title = 'Print Club · ' + copy[code].edit
          }}>{code === 'en' ? 'EN' : '日本語'}</button>)}
      </div>
    </header>
    <main>
      <form noValidate onSubmit={save}>
        <h1>{t.edit}</h1>
        {input('title')}
        <div className="row contact">{input('email', 'email')}{input('capacity')}</div>
        <div className="row">{input('startsOn', 'date')}{input('endsOn', 'date')}</div>
        <div className="actions">
          <span role="status" className={status}>
            {status === 'saved' ? t.saved : status === 'invalid' ? t.unsaved : isDirty ? t.pending : ''}
          </span>
          <button type="button" disabled={!isDirty} onClick={() => setEditor(editor.reset())}>{t.reset}</button>
          <button type="submit" className="save" disabled={!isDirty}>{t.save}</button>
        </div>
      </form>
      <Poster draft={draft} locale={locale} hasDates={!error('startsOn') && !error('endsOn')} hasSeats={!error('capacity')}/>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<Editor />)
