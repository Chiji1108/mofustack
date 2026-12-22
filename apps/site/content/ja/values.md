# 精度を保つ

何を正確に残すかを基準に、整数、固定小数、時点の型を選びます。

## ID の全範囲を扱う [#integers]

```ts
import { integer, uint64, json, toSafeNumber } from '@mofustack/schema'

const Seats = integer().nonnegative()
const Id = uint64()
const id = json(Id).decode('18446744073709551615')
console.log(typeof id) // bigint
console.log(Seats.safeParse(2 ** 53).success) // false
```

`integer()` は JavaScript の安全整数です。`uint64()` は TypeScript で `bigint`、JSON で十進文字列です。この ID を `toSafeNumber(id)` に渡すと `RangeError` になります。JSON の数値が丸められた後に `bigint` へ変換しても元の桁は戻りません。

## 金額の桁を守る [#decimal]

```ts
import { decimal, roundDecimal, unscaled } from '@mofustack/schema'

const Price = decimal(10, 2).min('0')
console.log(Price.parse('1.0')) // 1.00
console.log(Price.safeParse('1.005').success) // false
console.log(roundDecimal('1.005', Price, 'halfEven')) // 1.00
console.log(roundDecimal('1.005', Price, 'halfAway')) // 1.01
console.log(unscaled(Price.parse('12.50'))) // 1250n
```

第1引数は全体の桁数、第2引数は小数部の桁数です。余分なゼロは除去できます。ゼロ以外の桁を落とすときは丸め方を指定します。通貨は別の項目で持たせます。すべての通貨で小数2桁を使うとは限りません。

## 同じ瞬間を保存する [#time]

```ts
import { instant, epochNanoseconds, toDate } from '@mofustack/schema'

const Stamp = instant()
const before = Stamp.parse('1970-01-01T08:59:59.999999999+09:00')
console.log(before) // 1969-12-31T23:59:59.999999999Z
console.log(epochNanoseconds(before)) // -1n
console.log(toDate(before, { precision: 'floor' }).getTime()) // -1
```

`instant` は UTC の小数秒9桁で書き出します。元の時差は残りません。`Date` はミリ秒単位なので、`toDate(before)` は例外になります。この例では過去方向への切り捨てを選びました。毎週の予定には現地の日付・時刻・地域名を保存し、夏時間はアプリ側で扱います。

## 測定値を表す [#binary]

`number()` は有限の倍精度浮動小数点数を受け取ります。正負のゼロを同一視し、NaN と無限大を拒否します。`0.1 + 0.2` と `0.3` は異なります。[型対応表](/docs/types)や[変換の実例](/playground?tab=values)を参照してください。
