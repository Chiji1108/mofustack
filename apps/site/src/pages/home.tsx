import { lazy, Suspense, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Braces,
  PanelsTopLeft,
  Play,
  Database,
  RefreshCw,
  SlidersHorizontal,
  BetweenHorizontalStart,
} from 'lucide-react'
import { useLang } from '../ui/lang'
import { Mascot } from '../ui/mascot'
import { CopyButton, Mark, Switches } from '../ui/primitives'
import profile from '../generated/profile.json'
import { languages, names, nativeFiles, type Native } from '../play/catalog'
const MiniForm = lazy(async () => ({ default: (await import('../ui/mini-form')).MiniForm }))

function Showcase() {
  const { t, url } = useLang()
  const [side, select] = useState<Native | 'form'>('swift')
  const [visited, visit] = useState(false)
  function set(tab: Native | 'form') {
    if (tab === 'form') visit(true)
    select(tab)
  }
  return (
    <section className="demo-wrap" aria-label={t('Profile code example', 'プロフィールのコード例')}>
      <div className="code-pair">
        <div className="pane">
          <div className="demo-head">
            <div className="file-label">
              <Mark lang="typescript" />
              profile.ts
            </div>
            <CopyButton value={profile.typescript.code} />
          </div>
          <div
            className="demo-code"
            tabIndex={0}
            role="region"
            aria-label="profile.ts"
            dangerouslySetInnerHTML={{ __html: profile.typescript.html }}
          />
        </div>
        <span className="link-arrow" aria-hidden="true">
          <ArrowRight size={17} />
        </span>
        <div className="pane destination">
          <div className="demo-head">
            <Switches
              values={[...languages, 'form']}
              selected={side}
              choose={set}
              label={t('Preview', 'プレビュー')}
              render={(lang) =>
                lang === 'form' ? (
                  <>
                    <PanelsTopLeft size={17} />
                    {t('Form', 'フォーム')}
                  </>
                ) : (
                  <>
                    <Mark lang={lang} />
                    {names[lang]}
                  </>
                )
              }
            />
            {side !== 'form' && (
              <CopyButton
                key={side}
                title={t('Copy the full ' + nativeFiles[side], nativeFiles[side] + ' 全体をコピー')}
                value={async () => (await import('../generated/profile-files.json')).default[side]}
              />
            )}
          </div>
          {visited && (
            <div hidden={side !== 'form'}>
              <Suspense
                fallback={
                  <div className="mini-form" role="status">
                    {t('Loading form…', '読み込み中…')}
                  </div>
                }
              >
                <MiniForm />
              </Suspense>
            </div>
          )}
          {side !== 'form' && (
            <div
              className="demo-code"
              tabIndex={0}
              role="region"
              aria-label={names[side]}
              dangerouslySetInnerHTML={{ __html: profile[side].html }}
            />
          )}
        </div>
      </div>
      <div className="demo-caption">
        <span>
          {side === 'form'
            ? t('Try entering two emoji for the avatar.', 'アバターに絵文字を2個入力してみてください。')
            : t('Model excerpt · Copy for the complete file', '生成モデルの抜粋 · コピーでファイル全体を取得')}
        </span>
        <a
          className="inline-link"
          href={url('/playground') + '?' + (side === 'form' ? 'tab=forms' : 'example=profile&view=' + side)}
        >
          {side === 'form'
            ? t('Explore form state', 'フォームの状態を見る')
            : t('Edit in Playground', 'プレイグラウンドで編集')}
          <ArrowUpRight size={15} />
        </a>
      </div>
    </section>
  )
}

export function Home() {
  const { ja, t, url } = useLang()
  return (
    <>
      <div className="intro-art">
        <section className="wrap intro">
          <div className="intro-copy">
            <a className="preview-tag" href={url('/docs#status')}>
              <span />
              {t('Developer preview', '開発プレビュー')}
              <ArrowUpRight size={13} />
            </a>
            <h1 className="display">
              {ja ? (
                <>
                  ひとつの定義を、
                  <br />
                  <em>4つの言語で。</em>
                </>
              ) : (
                <>
                  One schema.
                  <br />
                  <em>Four languages.</em>
                </>
              )}
            </h1>
            <p>
              {t(
                'Define your data in TypeScript. Generate native models and validators for Swift, Kotlin, and Rust.',
                'TypeScript のスキーマから、Swift・Kotlin・Rust のモデルと検証コードを生成。どの端末でも同じルールを使えます。',
              )}
            </p>
            <div className="actions">
              <a className="button primary" href={url('/docs/start')}>
                {t('Get started', 'はじめる')}
                <ArrowRight size={18} />
              </a>
              <a className="button secondary" href={url('/playground')}>
                <Play size={16} />
                {t('Playground', 'プレイグラウンド')}
              </a>
            </div>
          </div>
          <Mascot />
        </section>
        <div className="wrap">
          <Showcase />
        </div>
      </div>
      <section className="wrap section tool-section">
        <div className="eyebrow">{t('The libraries', 'ライブラリ')}</div>
        <h2>
          {t(
            'Start with a schema. Add a form when you need one.',
            'モデルを宣言して、必要な画面にフォームを。',
          )}
        </h2>
        <div className="tools">
          <a className="tool schema-tool" href={url('/schema')}>
            <div>
              <span className="glyph schema">
                <Braces />
              </span>
              <ArrowUpRight />
            </div>
            <h3>Mofu Schema</h3>
            <p>
              {t(
                'Infer types, catch invalid input, and keep exact values through JSON. The TypeScript core has zero runtime dependencies.',
                '型を推論し、不正な入力を検出。JSON で受け渡すときも値の精度を保ちます。TypeScript コアの実行時依存はゼロです。',
              )}
            </p>
            <div className="mini-example">
              <code>decimal(10, 2).parse('12.5')</code>
              <span>→</span>
              <code>'12.50'</code>
            </div>
          </a>
          <a className="tool forms-tool" href={url('/forms')}>
            <div>
              <span className="glyph forms">
                <PanelsTopLeft />
              </span>
              <ArrowUpRight />
            </div>
            <h3>Mofu Forms</h3>
            <p>
              {t(
                'Keep partial text while someone types. Validate on blur and save only the fields that changed. Use the UI you already have.',
                '入力中の文字を残し、フォーカスが外れたら検証します。今の UI を使いながら、変更された項目だけを保存できます。',
              )}
            </p>
            <div className="mini-example">
              <code>draft.count</code>
              <code>'0032'</code>
              <span>→</span>
              <code>32</code>
            </div>
          </a>
        </div>
        <div className="roadmap">
          <span>{t('Planned', '今後の構想')}</span>
          <a href={url('/orm')}>
            <Database size={17} /> Mofu ORM <ArrowRight size={14} />
          </a>
          <a href={url('/sync')}>
            <RefreshCw size={17} /> Mofu Sync <ArrowRight size={14} />
          </a>
        </div>
      </section>
      <section className="wrap section next">
        <div>
          <h2>{t('Try the edge cases.', '境界値を試す')}</h2>
          <p>
            {t(
              'Can a family emoji fit in one avatar? Will a 64-bit ID survive JSON?',
              '家族の絵文字は1個？ 64ビットの ID は JSON で往復しても同じ？',
            )}
          </p>
        </div>
        <div className="actions">
          <a className="button secondary" href={url('/examples')}>
            <BetweenHorizontalStart size={17} />
            {t('Examples', 'サンプル')}
          </a>
          <a className="button primary" href={url('/playground?tab=values')}>
            <SlidersHorizontal size={17} />
            {t('Try values', '値を変換する')}
          </a>
        </div>
      </section>
    </>
  )
}
