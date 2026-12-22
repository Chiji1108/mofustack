import { Database, RefreshCw, ArrowRight, Smartphone, Braces, ArrowDown, Binary } from 'lucide-react'
import { useLang } from '../ui/lang'
import './explore.css'

export function Plan() {
  const { url, t, route } = useLang()
  const db = route === '/orm'
  const Icon = db ? Database : RefreshCw
  const product = db ? 'Mofu ORM' : 'Mofu Sync'
  const points = db
    ? ([
        [Braces, 'Mofu Schema', 'uint64()'],
        [Database, 'SQLite', 'BLOB · 8 bytes'],
        [Braces, 'TypeScript', '18446744073709551615n'],
      ] as const)
    : ([
        [Smartphone, t('Older app', '旧版アプリ'), '{ "memo": null }'],
        [Binary, 'Protobuf', t('Explicit clear', '値をクリア')],
        [Smartphone, t('Newer app', '新版アプリ'), t('Other fields kept', 'ほかの項目は維持')],
      ] as const)
  return (
    <div className="wrap plan">
      <div>
        <div className="status-badge">
          <Icon size={16} />
          {t('Planned', '構想中')}
        </div>
        <h1 className="display">{product}</h1>
        <p>
          {db
            ? t(
                'The goal is to store Mofu models in a local SQLite database and read them back with the same meaning and precision.',
                'Mofu のモデルをローカルの SQLite に保存し、意味も精度も保ったまま取り出せるようにする構想です。',
              )
            : t(
                'The goal is to exchange changes between devices over Protobuf, even when those devices run different versions of an app.',
                'バージョンが違うアプリの間でも、Protobuf を使って変更を端末間でやり取りできるようにする構想です。',
              )}
        </p>
        <p>
          {t(
            'Only the storage and transport experiments are available today. There is no package or public API yet.',
            '現在あるのは保存と通信の実験です。パッケージや公開 API はまだありません。',
          )}
        </p>
        <div className="actions">
          <a className="button primary" href={url('/benchmarks#precision')}>
            {t('See the experiment', '実験結果を見る')}
            <ArrowRight size={17} />
          </a>
          <a className="button secondary" href={url(db ? '/docs/types' : '/docs/updates')}>
            {db ? t('Type mappings', '型対応表') : t('Partial updates', '部分更新')}
          </a>
        </div>
      </div>
      <figure>
        <figcaption>{t('An experiment', '実験例')}</figcaption>
        <ol>
          {points.map(([Symbol, name, value], i) => (
            <li key={name}>
              {i > 0 && <ArrowDown size={19} />}
              <div>
                <span>
                  <Symbol size={17} />
                  {name}
                </span>
                <code>{value}</code>
              </div>
            </li>
          ))}
        </ol>
        <p>
          {db
            ? t(
                'SQLite integers are signed. This test stores every unsigned 64-bit value in eight bytes, in big-endian order.',
                'SQLite の整数は符号付きです。実験では符号なし64ビット整数の全域をビッグエンディアンの8バイトで保存しました。',
              )
            : t(
                'The test applied a patch to an existing record. Fields the sender did not know about survived the update.',
                '実験では、既存のレコードに差分を適用し、送信側が知らない項目も更新後に残ることを確かめました。',
              )}
        </p>
      </figure>
    </div>
  )
}
