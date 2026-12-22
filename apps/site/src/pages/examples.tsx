import {
  ArrowUpRight,
  Bird,
  Braces,
  CalendarDays,
  Fingerprint,
  GitCompareArrows,
  Ticket,
  User,
  Play,
  ArrowRight,
  type LucideIcon,
} from 'lucide-react'
import { keys, samples, languages, names, type Sample } from '../play/catalog'
import { useLang } from '../ui/lang'
import { Mark } from '../ui/primitives'
import type { Text } from '../locale'
import './explore.css'

function details(t: Text): Record<Exclude<Sample, 'event'>, [LucideIcon, string, string, string]> {
  return {
    profile: [
      User,
      t(
        'Remove the avatar and see its default. Set a birthday to null and inspect the path of the issue.',
        'アバターを省略して既定値を確認。誕生日に null を指定すると、該当する項目にエラーが出ます。',
      ),
      'avatar',
      'validate',
    ],
    invoice: [
      Fingerprint,
      t(
        'Decode the largest unsigned 64-bit ID, an exact price, and a timestamp with nine fractional digits.',
        '符号なし64ビット整数の最大値、正確な金額、小数秒9桁の日時を復元します。',
      ),
      'amount',
      'validate',
    ],
    reaction: [
      Bird,
      t(
        'Try a flag, a family, and two paws. See which inputs count as one emoji across all four languages.',
        '国旗、家族、足跡2個を試して、4言語で絵文字1個と判定される入力を確認します。',
      ),
      'icon',
      'validate',
    ],
    workshop: [
      CalendarDays,
      t(
        'Make a speaker’s email invalid, or set the end before the start. Find the failing field inside the model.',
        '登壇者のメールアドレスを変えたり、終了日を開始日より前にしたりして、エラーの位置を調べます。',
      ),
      'speakers',
      'validate',
    ],
    patch: [
      GitCompareArrows,
      t(
        'Derive an update that excludes the ID. Compare the input and output types, then try clearing the bio.',
        'ID を除いた更新用モデルを作成。入出力の型を比べてから、自己紹介をクリアしてみましょう。',
      ),
      'MemberPatch',
      'types',
    ],
    ticket: [
      Ticket,
      t(
        'Read the generated draft for an integer input. Compare it to the model that holds the saved value.',
        '数値の入力欄に使う下書きの型と、保存する値を持つモデルの型を生成して比べます。',
      ),
      'TicketForm',
      'swift',
    ],
  }
}

export function Examples() {
  const { t, ja, url } = useLang()
  const examples = details(t)
  return (
    <div className="wrap explore">
      <div className="explore-head">
        <h1 className="display">{t('Examples', 'サンプル')}</h1>
        <p>
          {t(
            'Pick a starting point. Edit the example, change the input, or switch the output language in Playground.',
            'プレイグラウンドで宣言と入力を自由に書き換えられます。出力する言語も切り替えてみましょう。',
          )}
        </p>
      </div>
      <div className="examples-grid">
        {keys
          .filter((k) => k !== 'event')
          .map((key) => {
            const sample = samples[key]
            const [Icon, desc, field, view] = examples[key]
            const code = sample.source
              .split('\n')
              .find((l) => l.includes(field))!
              .trim()
              .replace(/^const /, '')
              .replace(/,$/, '')
            return (
              <a key={key} className="example" href={url('/playground?example=' + key + '&view=' + view)}>
                <span>
                  <Icon size={23} />
                  <ArrowUpRight size={17} />
                </span>
                <h2>{sample.title[ja ? 1 : 0]}</h2>
                <p>{desc}</p>
                <code>{code}</code>
              </a>
            )
          })}
      </div>
      <div className="experiences">
        <section>
          <div className="eyebrow">
            <Play size={14} />
            {t('Interactive', 'デモ')}
          </div>
          <h2>{t('See what would be saved', '保存する差分を確認')}</h2>
          <p>
            {t(
              'Edit the ticket count. Keep typing while the draft is invalid, then compare your input to the last saved value.',
              'チケットの枚数に「-」などの入力途中の値を入れてから、保存した値と比べてみましょう。',
            )}
          </p>
          <a className="inline-link" href={url('/playground?tab=forms')}>
            {t('Open the ticket form', 'チケットのフォームを試す')}
            <ArrowRight size={16} />
          </a>
        </section>
        <section>
          <div className="eyebrow">
            <Braces size={16} />
            {t('Native code', 'ネイティブコード')}
          </div>
          <h2>{t('Edit an event in a native app', 'ネイティブアプリでイベントを編集')}</h2>
          <p>
            {t(
              'Generate an event model. Try the field validator and save the draft in your language.',
              'イベントのモデルを生成し、各言語で項目を検証して下書きを確定します。',
            )}
          </p>
          <div className="native-links">
            {languages.map((lang) => (
              <a key={lang} className="inline-link" href={url('/docs/' + lang)}>
                <Mark lang={lang} />
                {names[lang]}
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
