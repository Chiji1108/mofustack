import type { Text } from './locale.ts'

export const origin = 'https://mofustack.dev'

export function pages(t: Text) {
  return {
    '/': {
      title: t('MofuStack · One schema. Four languages.', 'MofuStack · ひとつの定義を、4つの言語で。'),
      description: t(
        'Define your data in TypeScript. Generate native Swift, Kotlin, and Rust models that follow the same validation rules. Try Mofu Schema and Mofu Forms in your browser.',
        'TypeScript の宣言から Swift・Kotlin・Rust のモデルと検証器を生成。Mofu Schema と Mofu Forms をブラウザーで試せます。',
      ),
    },
    '/schema': {
      title: 'Mofu Schema',
      description: t(
        'Infer types, validate data, and convert values without losing precision. Generate native code when you need it.',
        '型推論、データの検証、精度を保つ変換をひとつの宣言で。必要に応じてネイティブコードも生成できます。',
      ),
    },
    '/forms': {
      title: 'Mofu Forms',
      description: t(
        'Keep what people type, validate as they edit, and send only the fields that changed. Try a working form.',
        '入力途中の文字列を残しながら検証し、変更があった項目だけを保存するフォームを試せます。',
      ),
    },
    '/orm': {
      title: t('Mofu ORM · Planned', 'Mofu ORM · 構想中'),
      description: t(
        'Planned local storage for Mofu models in SQLite. Explore the precision tests that inform the design.',
        'SQLite を使ったローカル保存の構想と、型ごとの保存精度を確認する実験を紹介します。',
      ),
    },
    '/sync': {
      title: t('Mofu Sync · Planned', 'Mofu Sync · 構想中'),
      description: t(
        'A plan for Protobuf synchronization between devices. See how partial updates can keep newer fields intact.',
        'Protobuf を使った端末間同期の構想です。新しい項目を残したまま古い端末から部分更新する方法を検証しました。',
      ),
    },
    '/playground': {
      title: t('Playground', 'プレイグラウンド'),
      description: t(
        'Edit a TypeScript schema, validate JSON, inspect generated models, and test form edits locally in your browser.',
        'TypeScript のスキーマ編集、JSON の検証、生成コードの確認、フォーム入力をブラウザー内で試せます。',
      ),
    },
    '/examples': {
      title: t('Examples', 'サンプル'),
      description: t(
        'Open runnable examples of profiles, exact prices, reactions, forms, nested models, and partial updates.',
        'プロフィール、金額、リアクション、フォーム、入れ子のモデル、部分更新の実行例を試せます。',
      ),
    },
    '/benchmarks': {
      title: t('Benchmarks', 'ベンチマーク'),
      description: t(
        'Compare validation behavior, bundle sizes, generated code, and the cost of optional features on a small model.',
        '小さなモデルで検証結果、バンドルサイズ、生成コード、追加機能のコストを比較します。',
      ),
    },
  }
}
