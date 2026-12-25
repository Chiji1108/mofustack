import { useState } from 'react'
import { ArrowRight, ArrowUpRight, Database, FileCode2, Terminal } from 'lucide-react'
import results from '../generated/snapshot.json'
import { useLang } from '../ui/lang'
import { CopyButton, Switches } from '../ui/primitives'
import './explore.css'
import './benchmarks.css'

const format = (v: number) => v.toLocaleString('en-US')
const metrics = ['gzip', 'check', 'length'] as const
const commands = `npm ci
npm run measure:compare
npm run measure:features
npm run measure:native
npm run verify:interop`

function Profile() {
  const { t } = useLang()
  const [metric, select] = useState<(typeof metrics)[number]>('gzip')
  const titles = {
    gzip: t('Gzip size', 'gzip サイズ'),
    check: t('Type check', '型検査'),
    length: t('Declaration', '宣言の長さ'),
  }
  const units = { gzip: 'B', check: 'ms', length: t('chars', '字') }
  const max = Math.max(...results.profile.map((row) => row[metric]))
  return (
    <section aria-labelledby="profile">
      <h2 id="profile">{t('A small profile', '小さなプロフィール')}</h2>
      <p>
        {t(
          'All eight declarations check the same 40 JSON inputs. A name has 1–50 Unicode scalars, an optional age is an integer from 0 to 150, and a required bio can be null or up to 500 scalars. Unknown keys fail.',
          '8通りの宣言に同じ40件の JSON を渡しました。名前は1〜50文字、年齢は省略できる0〜150の整数です。自己紹介は必須で null または500文字以内。文字数は Unicode スカラーで数え、未知のキーは拒否します。',
        )}
      </p>
      <div className="plot">
        <Switches
          values={metrics}
          selected={metric}
          choose={select}
          label={t('Metric', '計測対象')}
          render={(v) => titles[v]}
        />
        <table aria-label={titles[metric]}>
          <thead>
            <tr>
              <th>{t('Library', 'ライブラリ')}</th>
              <th className="track-col">{titles[metric]}</th>
              <th className="amount-col">{units[metric]}</th>
              <th>{t('Diffs', '判定の差')}</th>
              <th>age: undefined</th>
            </tr>
          </thead>
          <tbody>
            {results.profile.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td className="track-col">
                  <div className="track">
                    <div style={{ width: (100 * row[metric]) / max + '%' }} />
                  </div>
                </td>
                <td className="amount-col">{format(row[metric])}</td>
                <td>{row.diffs} / 40</td>
                <td>{row.accepts ? t('Accept', '受理') : t('Reject', '拒否')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="explain-measure" aria-live="polite">
          {metric === 'gzip'
            ? t(
                'Browser ESM with esbuild 0.28.2, ES2023, minification and gzip level 9. Includes the declaration and validation call. Valibot was smallest in this run.',
                'esbuild 0.28.2 でブラウザー向け ESM を ES2023 にまとめ、minify 後に gzip レベル9で圧縮。宣言と検証呼び出しを含み、この実行では Valibot が最小でした。',
              )
            : metric === 'check'
              ? t(
                  'Median Check time over five TypeScript runs with strict, exactOptionalPropertyTypes, and library checks enabled. Includes declaration files.',
                  'TypeScript の Check time を5回計測した中央値です。strict と exactOptionalPropertyTypes を有効にして、型定義ファイルも検査しました。',
                )
              : t(
                  'Characters in the declaration expression after removing whitespace. Imports and type aliases are excluded.',
                  '宣言式から空白を取り除いた文字数です。import と型別名は除きます。',
                )}
        </p>
      </div>
      <details>
        <summary>{t('Why do three results differ?', '3件の違いはどこから？')}</summary>
        <p>
          {t(
            'Three long strings with emoji or characters beyond the Basic Multilingual Plane exposed a difference in how length is counted. The ArkType narrow variant counts Unicode scalars explicitly, as do the Valibot and Effect versions. The table compares acceptance only. Error paths and wording can differ.',
            '絵文字や基本多言語面以外の文字を含む長い文字列で、長さの数え方に差が出ました。ArkType の narrow 版、Valibot、Effect ではスカラー数を明示しています。比較対象は合否で、エラーのパスや表示文は異なります。',
          )}
        </p>
        <p>
          {t(
            'The last column uses a separate JavaScript object. JSON cannot express undefined. We used Value.Check for TypeBox and Standard Schema validation for the other libraries.',
            '最後の列は JSON で表せない undefined を含む JavaScript オブジェクトの検査です。TypeBox には Value.Check、それ以外には Standard Schema の検証を使いました。',
          )}
        </p>
      </details>
    </section>
  )
}

function Features() {
  const { t, url } = useLang()
  const labels = [
    'text()',
    t('Text rules', '文字列の条件'),
    'emoji()',
    t('Two emoji modes', '絵文字の2モード'),
    'form(…text())',
    t('Exact values', '高精度の値'),
  ]
  return (
    <section aria-labelledby="features">
      <h2 id="features">{t('What reaches the browser?', '使わない機能は含まれる？')}</h2>
      <p>
        {t(
          'Each entry imports Forms and the emoji builder by name. Only the declaration changes. The single-text-field example includes zero bytes from either optional module.',
          'すべての例で Forms と emoji を名前付きインポートし、宣言だけを変えました。文字列1項目の例では、絵文字の照合表も Forms モジュールも出力は0バイトでした。',
        )}
      </p>
      <div
        className="simple-table"
        tabIndex={0}
        role="region"
        aria-label={t('Feature sizes in bytes', '機能ごとのバイト数')}
      >
        <table>
          <thead>
            <tr>
              <th>{t('Declaration', '宣言')}</th>
              <th>Min (B)</th>
              <th>Gzip (B)</th>
              <th>{t('Emoji data', '絵文字表')} (B)</th>
              <th>Forms (B)</th>
            </tr>
          </thead>
          <tbody>
            {results.features.map((row, i) => (
              <tr key={i}>
                <th scope="row">{labels[i]}</th>
                <td>{format(row.min)}</td>
                <td>{format(row.gzip)}</td>
                <td>{format(row.emoji)}</td>
                <td>{format(row.forms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        {t(
          'Min and Gzip are complete bundles. The final two columns are uncompressed contributions reported by esbuild. The last example uses Decimal, uint64, instant, and bytes.',
          'Min と Gzip はバンドル全体の値です。右の2列は esbuild が報告した圧縮前の内訳です。最後の例には Decimal、uint64、instant、bytes を使いました。',
        )}
      </p>
      <a className="inline-link" href={url('/playground?tab=values&kind=emoji')}>
        {t('Try the emoji rules', '絵文字の判定を試す')}
        <ArrowUpRight size={15} />
      </a>
    </section>
  )
}

function Native() {
  const { t, url } = useLang()
  return (
    <section aria-labelledby="native">
      <h2 id="native">{t('Native validation', 'ネイティブの検証')}</h2>
      <p>
        {t(
          'The Workshop example generates native code without JSON codecs. Each test alternates valid and invalid inputs 20,000 times. After four warmups, we report the median of seven batches per validation.',
          'Workshop の例を JSON コーデックなしで生成しました。正常と異常を交互に2万回検証し、4組のウォームアップ後に7組の中央値を1回あたりに換算しています。',
        )}
      </p>
      <div
        className="simple-table"
        tabIndex={0}
        role="region"
        aria-label={t('Native results', 'ネイティブ計測結果')}
      >
        <table>
          <thead>
            <tr>
              <th>{t('Language', '言語')}</th>
              <th>{t('Source', 'ソース')} (B)</th>
              <th>{t('Build', 'ビルド')} (ms)</th>
              <th>{t('Artifact', '成果物')} (B)</th>
              <th>{t('Field', '単一項目')} (ns)</th>
              <th>Event (ns)</th>
              <th>EventForm (ns)</th>
            </tr>
          </thead>
          <tbody>
            {results.native.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {[row.source, row.build, row.binary, row.field, row.event, row.form].map((v, i) => (
                  <td key={i}>{format(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        {t(
          'Each build includes the test app. Build times leave out the shared Mofu Schema library. The Swift and Rust executables contain it. The Kotlin JAR leaves it out, along with the JVM and the standard library. These artifact sizes cannot predict app download sizes.',
          'ビルドはテストアプリ込みで各1回です。時間には Mofu Schema の共有ライブラリを含みません。Swift と Rust の実行ファイルには共有ライブラリが入っています。Kotlin の JAR には共有ライブラリ、JVM、標準ライブラリが入っていません。アプリのダウンロードサイズとは異なります。',
        )}
      </p>
      <a className="inline-link" href={url('/docs/generate#try')}>
        <FileCode2 size={16} />
        {t('Compare the native code', '言語ごとのコードを比較')}
        <ArrowRight size={16} />
      </a>
    </section>
  )
}

function Precision() {
  const { t, url } = useLang()
  return (
    <section aria-labelledby="precision">
      <h2 id="precision">{t('Do the values survive a round trip?', '保存と通信のあとも値は同じ？')}</h2>
      <p>
        {t(
          'One local experiment sent 48 receipts and nine updates through Swift, Kotlin, Rust, and TypeScript. It used two SQLite files on one Mac, JSON, and binary Protobuf. All 15 field orders matched across the languages and databases.',
          '1台の Mac 上で2つの SQLite ファイルと JSON、Protobuf バイナリを使い、48件の領収書と9回の更新を Swift・Kotlin・Rust・TypeScript で往復させました。全15項目の並び順が4言語と両 DB で一致しました。',
        )}
      </p>
      <div className="trip">
        {['TypeScript', 'Swift', 'Kotlin', 'Rust', 'Swift', 'TypeScript'].map((name, i) => (
          <div key={i}>
            {i > 0 && <ArrowRight size={16} />}
            <span>
              {name}
              <small>{['JSON', 'SQLite A', 'Protobuf', 'SQLite B', 'JSON', t('Check', '照合')][i]}</small>
            </span>
          </div>
        ))}
      </div>
      <ul>
        <li>
          {t(
            'SQLite rounded 999999999999999999.99 to 1000000000000000000 in a DECIMAL column. Canonical text preserved the amount.',
            'SQLite の DECIMAL 列で 999999999999999999.99 が 1000000000000000000 に丸まりました。桁数を揃えたテキストで保存すると正確に復元できました。',
          )}
        </li>
        <li>
          {t(
            'A big-endian eight-byte BLOB kept unsigned 64-bit IDs in order. The Protobuf field used uint64.',
            '符号なし64ビット整数はビッグエンディアンの8バイト BLOB で順序を保持。Protobuf では uint64 を使いました。',
          )}
        </li>
        <li>
          {t(
            'The Rust JSON reader used float_roundtrip to preserve binary64. A separate upgrade test applied an old patch and kept the new fields.',
            'Rust の JSON 読み取りには binary64 を保つ float_roundtrip を使用。別の移行試験では、旧版の差分を適用した後も新しい項目を保持しました。',
          )}
        </li>
      </ul>
      <p className="note">
        {t(
          'This exercise covers codecs and storage. Device networking and conflict resolution remain open work. Mofu ORM and Mofu Sync are planned.',
          '実験の対象は変換と保存です。実機通信や競合解決は今後の課題で、Mofu ORM と Mofu Sync は構想段階です。',
        )}
      </p>
      <a className="inline-link" href={url('/docs/types')}>
        <Database size={16} />
        {t('Explore the type mappings', '型対応表を見る')}
        <ArrowRight size={16} />
      </a>
    </section>
  )
}

export function Benchmarks() {
  const { t } = useLang()
  return (
    <div className="wrap explore measurements">
      <div className="explore-head">
        <h1 className="display">{t('Benchmarks', 'ベンチマーク')}</h1>
        <p>
          {t(
            'One recorded run on macOS arm64 with Node.js 26.15.1 and TypeScript 7.1.2. Your results will vary with the model, imports, hardware, and caches.',
            'macOS arm64、Node.js 26.15.1、TypeScript 7.1.2 での計測例です。モデル、インポート、ハードウェア、キャッシュによって結果は変わります。',
          )}
        </p>
        <div className="bench-jump">
          <a href="#profile">Profile</a>
          <a href="#features">{t('Bundle size', 'サイズ')}</a>
          <a href="#native">{t('Native', 'ネイティブ')}</a>
          <a href="#precision">{t('Precision', '精度')}</a>
          <a href="#reproduce">{t('Reproduce', '再現方法')}</a>
        </div>
      </div>
      <Profile />
      <Features />
      <Native />
      <Precision />
      <section aria-labelledby="reproduce">
        <h2 id="reproduce">{t('Reproduce this run', '計測を再現する')}</h2>
        <p>
          {t(
            'In a MofuStack source checkout, run these commands at the root. The original run used Swift 6.4.4, Rust 1.100.1, JDK 25, Gradle 9.9.4 and Kotlin 2.4.21. See docs/measurements.md for build flags and scripts/measure.mjs for the declarations.',
            'MofuStack のソースが手元にある場合はルートで次を実行します。計測時は Swift 6.4.4、Rust 1.100.1、JDK 25、Gradle 9.9.4、Kotlin 2.4.21 を使用しました。ビルド条件は docs/measurements.md、宣言は scripts/measure.mjs で確認できます。',
          )}
        </p>
        <div className="bench-code">
          <div>
            <span>
              <Terminal size={17} /> Shell
            </span>
            <CopyButton value={commands} />
          </div>
          <pre>{commands}</pre>
        </div>
      </section>
    </div>
  )
}
