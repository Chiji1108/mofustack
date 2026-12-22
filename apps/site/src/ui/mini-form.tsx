import { useState } from 'react'
import { Check } from 'lucide-react'
import { object, text, emoji, date, formatIssue } from '@mofustack/schema'
import { form } from '@mofustack/forms'
import { useLang } from './lang'

const Profile = object({
  name: text().nonempty(),
  avatar: emoji().default('🐾'),
  birthday: date().optional(),
})
const ProfileForm = form(Profile)

export function MiniForm() {
  const { lang, t } = useLang()
  const [edit, set] = useState(() => ProfileForm.edit(Profile.create({ name: 'Mofu' })))
  const issue = edit.issues[0]
  return (
    <form
      className="mini-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        set(edit.commit())
      }}
    >
      <div>
        <label>
          {t('Name', '名前')}
          <input value={edit.draft.name} onChange={(e) => set(edit.set('name', e.target.value))} />
        </label>
        <label>
          {t('Avatar', 'アバター')}
          <input
            aria-invalid={edit.field('avatar').issues.length > 0}
            value={edit.draft.avatar}
            onChange={(e) => set(edit.set('avatar', e.target.value))}
          />
        </label>
        <label>
          {t('Birthday', '誕生日')}
          <input
            placeholder="YYYY-MM-DD"
            value={edit.draft.birthday ?? ''}
            onChange={(e) =>
              set(e.target.value ? edit.set('birthday', e.target.value) : edit.unset('birthday'))
            }
          />
        </label>
      </div>
      <div>
        <p role="status" className={issue ? 'invalid' : 'valid'}>
          {issue ? (
            formatIssue(issue, lang)
          ) : (
            <>
              <Check size={15} />
              {edit.status === 'saved'
                ? t('Saved locally', 'この画面で保存しました')
                : t('Valid profile', '検証に合格')}
            </>
          )}
        </p>
        <button type="submit" className="button primary small">
          {t('Save', '保存')}
        </button>
      </div>
    </form>
  )
}
