import type { Format, Operator } from './rules.js'

export const comparisonCodes = {
  '<': 'compare.lt', '<=': 'compare.lte', '>': 'compare.gt', '>=': 'compare.gte',
  '==': 'compare.eq', '!=': 'compare.ne',
} as const satisfies Record<Operator, string>

export type BuiltinCode =
  | 'required' | 'not_nullable' | 'unknown_key' | 'patch.excluded' | 'patch.unset'
  | 'type.object' | 'type.text' | 'type.integer' | 'type.number' | 'type.boolean' | 'type.array'
  | 'text.trimmed' | 'text.startsWith' | 'text.endsWith' | 'text.includes'
  | 'text.minLength' | 'text.maxLength' | 'text.unicode'
  | 'format.emoji' | 'enum.value' | 'variant.tag'
  | 'integer.unsafe' | 'integer.minimum' | 'integer.maximum'
  | 'number.minimum' | 'number.maximum'
  | 'array.minItems' | 'array.maxItems'
  | 'json.syntax' | 'codec.decode' | 'codec.encode' | 'codec.lossy'
  | 'type.bigint' | 'integer.syntax' | 'int64.range' | 'uint64.range' | 'wide.minimum' | 'wide.maximum'
  | 'decimal.syntax' | 'decimal.precision' | 'decimal.scale' | 'decimal.minimum' | 'decimal.maximum'
  | 'instant.syntax' | 'instant.range'
  | 'type.bytes' | 'bytes.base64' | 'bytes.minLength' | 'bytes.maxLength'
  | `format.${Format}` | (typeof comparisonCodes)[Operator]

export type IssueCode = BuiltinCode | `app.${string}`

export interface Issue {
  readonly path: readonly (string | number)[]
  readonly code: IssueCode
  readonly message: string
  readonly limit?: number
  readonly exactLimit?: string
  readonly other?: string
  readonly expected?: string
}

export type Messages = Partial<Record<IssueCode, string>>
export type Locale = 'en' | 'ja'

// This table also supplies generated Swift, Kotlin and Rust. No process-global locale.
const en = {
  required: 'This value is required.',
  not_nullable: 'Expected a non-null value.',
  unknown_key: 'Remove this unrecognized key.',
  'patch.excluded': 'This patch cannot change this field.',
  'patch.unset': 'An omitted key means no change. Use an explicit removal operation.',
  'type.object': 'Expected a plain object.',
  'type.text': 'Expected a string.',
  'type.integer': 'Expected an integer.',
  'type.number': 'Expected a finite number.',
  'type.boolean': 'Expected a boolean.',
  'type.array': 'Expected an array.',
  'text.minLength': 'Length must be at least {limit}.',
  'text.maxLength': 'Length must be at most {limit}.',
  'text.unicode': 'Remove the unpaired UTF-16 surrogate.',
  'enum.value': 'Choose one of the allowed values: {expected}.',
  'variant.tag': 'Choose a valid type: {expected}.',
  'integer.unsafe': 'Expected an integer between −9007199254740991 and 9007199254740991.',
  'integer.minimum': 'Enter at least {limit}.',
  'integer.maximum': 'Enter at most {limit}.',
  'number.minimum': 'Enter at least {limit}.',
  'number.maximum': 'Enter at most {limit}.',
  'array.minItems': 'Item count must be at least {limit}.',
  'array.maxItems': 'Item count must be at most {limit}.',
  'json.syntax': 'Expected a valid JSON document.',
  'codec.decode': 'This value cannot be represented by the application type.',
  'codec.encode': 'This value cannot be converted to the schema type.',
  'codec.lossy': 'The conversion changes the value. Choose a more precise type or round explicitly.',
  'type.bigint': 'Use a bigint, such as 42n.',
  'integer.syntax': 'Expected a base-10 integer string without a plus sign or leading zeros.',
  'int64.range': 'Expected an integer from −9223372036854775808 to 9223372036854775807.',
  'uint64.range': 'Expected an integer from 0 to 18446744073709551615.',
  'wide.minimum': 'Enter at least {limit}.',
  'wide.maximum': 'Enter at most {limit}.',
  'decimal.minimum': 'Enter at least {limit}.',
  'decimal.maximum': 'Enter at most {limit}.',
  'decimal.syntax': 'Enter a decimal string such as "12.50" without exponents.',
  'decimal.precision': 'Use at most {limit} digits before the decimal point.',
  'decimal.scale': 'Use at most {limit} fractional digits. Round explicitly if needed.',
  'instant.syntax': 'Expected a timestamp with seconds and a known UTC offset, up to 9 fractional digits.',
  'instant.range': 'The UTC instant must fall within years 0001 to 9999.',
  'type.bytes': 'Expected a Uint8Array.',
  'bytes.base64': 'Expected standard padded base64 with zero pad bits.',
  'bytes.minLength': 'Supply at least {limit} bytes.',
  'bytes.maxLength': 'Supply at most {limit} bytes.',
  'text.startsWith': 'Start with “{expected}”.',
  'text.endsWith': 'End with “{expected}”.',
  'text.includes': 'Include “{expected}”.',
  'text.trimmed': 'Remove leading and trailing whitespace.',
  'format.base64': 'Use standard Base64 with canonical padding.',
  'format.slug': 'Use lowercase letters a–z and digits, separated by single hyphens.',
  'format.ulid': 'Enter a 26-character ULID beginning with 0–7.',
  'format.ipv4': 'Enter an IPv4 address without leading zeros.',
  'format.hostname': 'Enter an ASCII hostname without a port or trailing dot.',
  'format.emoji': 'Enter one emoji, for example 🐾.',
  'format.email': 'Enter an email address.',
  'format.url': 'Enter an HTTP or HTTPS URL.',
  'format.uuid': 'Enter a UUID in 8-4-4-4-12 form.',
  'format.date': 'Enter a valid date (YYYY-MM-DD).',
  'format.time': 'Enter a time (HH:mm or HH:mm:ss).',
  'format.dateTime': 'Enter a UTC timestamp, such as 2028-03-02T12:00:00Z.',
  'compare.lt': 'Must be less than {other}.',
  'compare.lte': 'Must be less than or equal to {other}.',
  'compare.gt': 'Must be greater than {other}.',
  'compare.gte': 'Must be greater than or equal to {other}.',
  'compare.eq': 'Must match {other}.',
  'compare.ne': 'Must differ from {other}.',
} satisfies Record<BuiltinCode, string>

const ja = {
  required: '入力してください。',
  not_nullable: 'null は指定できません。',
  unknown_key: '未定義の項目を削除してください。',
  'patch.excluded': 'この項目は更新の対象外です。',
  'patch.unset': '省略は変更なしを意味します。キーの削除を明示できる操作を使ってください。',
  'type.object': 'オブジェクトを指定してください。',
  'type.text': '文字列を入力してください。',
  'type.integer': '整数を入力してください。',
  'type.number': '有限の数値を入力してください。',
  'type.boolean': '真偽値を指定してください。',
  'type.array': '配列を指定してください。',
  'text.minLength': '{limit}文字以上で入力してください。',
  'text.maxLength': '{limit}文字以内で入力してください。',
  'text.unicode': '不正なサロゲートを取り除いてください。',
  'enum.value': '次の値から選んでください（{expected}）。',
  'variant.tag': '有効な種類を選んでください（{expected}）。',
  'integer.unsafe': '安全に表現できる範囲の整数を入力してください。',
  'integer.minimum': '{limit}以上で入力してください。',
  'integer.maximum': '{limit}以下で入力してください。',
  'number.minimum': '{limit}以上で入力してください。',
  'number.maximum': '{limit}以下で入力してください。',
  'array.minItems': '{limit}件以上指定してください。',
  'array.maxItems': '{limit}件以内で指定してください。',
  'json.syntax': '正しい JSON を指定してください。',
  'codec.decode': 'この値はアプリの型で表現できません。',
  'codec.encode': 'この値はスキーマの型に変換できません。',
  'codec.lossy': '往復変換で値が変わります。精度を上げるか丸め方を明示してください。',
  'type.bigint': '42n のような bigint を指定してください。',
  'integer.syntax': '先頭の + や余分なゼロのない10進整数の文字列を指定してください。',
  'int64.range': '−9223372036854775808 から 9223372036854775807 までの整数を指定してください。',
  'uint64.range': '0 から 18446744073709551615 までの整数を指定してください。',
  'wide.minimum': '{limit}以上で入力してください。',
  'wide.maximum': '{limit}以下で入力してください。',
  'decimal.minimum': '{limit}以上で入力してください。',
  'decimal.maximum': '{limit}以下で入力してください。',
  'decimal.syntax': '指数を使わず "12.50" のような十進文字列で入力してください。',
  'decimal.precision': '整数部を{limit}桁以内にしてください。',
  'decimal.scale': '小数部は{limit}桁までです。丸める場合は方法を指定してください。',
  'instant.syntax': '秒と UTC オフセットを指定し、小数秒は9桁以内にしてください。',
  'instant.range': 'UTC で西暦0001年から9999年までの時点を指定してください。',
  'type.bytes': 'Uint8Array を指定してください。',
  'bytes.base64': '標準 Base64 のパディングと末尾の未使用ビットを確認してください。',
  'bytes.minLength': '{limit}バイト以上で指定してください。',
  'bytes.maxLength': '{limit}バイト以内で指定してください。',
  'text.startsWith': '「{expected}」で始めてください。',
  'text.endsWith': '「{expected}」で終えてください。',
  'text.includes': '「{expected}」を含めてください。',
  'text.trimmed': '先頭と末尾の空白を取り除いてください。',
  'format.base64': '末尾のパディングを含む標準の Base64 で入力してください。',
  'format.slug': '半角英小文字と数字を使い、単語はハイフン1つで区切ってください。',
  'format.ulid': '0〜7で始まる26文字の ULID を入力してください。',
  'format.ipv4': '各区切りの先頭に余分な0を付けずに IPv4 アドレスを入力してください。',
  'format.hostname': 'ポート番号と末尾のドットを除いた ASCII のホスト名を入力してください。',
  'format.emoji': '絵文字を1つ入力してください（例 🐾）。',
  'format.email': 'メールアドレスを入力してください。',
  'format.url': 'HTTP または HTTPS の URL を入力してください。',
  'format.uuid': 'UUID を 8-4-4-4-12 形式で入力してください。',
  'format.date': '実在する日付を YYYY-MM-DD で入力してください。',
  'format.time': '時刻を HH:mm または HH:mm:ss で入力してください。',
  'format.dateTime': 'UTC の日時を指定してください（例 2028-03-02T12:00:00Z）。',
  'compare.lt': '{other}より小さい値を指定してください。',
  'compare.lte': '{other}以下の値を指定してください。',
  'compare.gt': '{other}より大きい値を指定してください。',
  'compare.gte': '{other}以上の値を指定してください。',
  'compare.eq': '{other}と同じ値を指定してください。',
  'compare.ne': '{other}とは異なる値を指定してください。',
} satisfies Record<BuiltinCode, string>

export const catalog = { en, ja }

function render(template: string, limit?: number | string, other?: string, expected?: string) {
  if (limit !== undefined) template = template.replaceAll('{limit}', String(limit))
  if (other !== undefined) template = template.replaceAll('{other}', () => other)
  if (expected !== undefined) template = template.replaceAll('{expected}', () => expected)
  return template
}

// Separate default diagnostics so bundlers can omit additional locales when formatIssue is unused.
export function defaultMessage(code: BuiltinCode, limit?: number | string, other?: string, expected?: string) {
  return render(en[code], limit, other, expected)
}

export function formatIssue(issue: Omit<Issue, 'message'> & { message?: string }, locale: Locale | Messages = 'en') {
  const messages: Messages = typeof locale === 'string' ? catalog[locale] : locale
  const template = messages[issue.code] ?? issue.message ?? issue.code
  return render(template, issue.exactLimit ?? issue.limit, issue.other, issue.expected)
}
