# Schema IR

バージョン付きの中間表現に、言語や保存先に依存しない検証規則を記録します。

## IR を作って検査する [#create]

```ts
import { integer, object } from '@mofustack/schema'
import { parseIR, toIR } from '@mofustack/schema/ir'

const Seat = object({ number: integer().positive() })
const ir = toIR({ Seat })
const restored = parseIR(JSON.parse(JSON.stringify(ir)))
console.log(restored.version) // 3
```

`toIR` は名前を付けた宣言を読み込みます。`parseIR` は未知の文書を検査します。CLI のスキーマ入力には `.ir.json` ファイルを指定できます。[プレイグラウンドの Schema IR](/playground?view=ir) で実際の形式を確認できます。

## バージョン3の構成 [#format]

`models` は名前付きの宣言の一覧です。各項目には型、必須かどうか、制約、既定値が入ります。`ref` は別モデルの名前、`patchOf` は部分更新の基になるモデルです。`inputs` はエクスポートしたフォームのテキスト項目を記録します。広い整数の境界値や Decimal の既定値には文字列を使います。

## バージョンを区別する [#versions]

IR のバージョンは文書の形式を表します。アプリのデータの版、DB の列、Protobuf のフィールド番号は含みません。絵文字の規則には Unicode の版も記録します。未対応の版は読み込み時に拒否します。

## アプリに残るもの [#boundary]

画面表示、独自のコールバック、変換関数はアプリ内で使います。JSON Schema は通信データの形を表します。生成先で Mofu の規則やエラーコードを再現する場合は Schema IR を使います。
