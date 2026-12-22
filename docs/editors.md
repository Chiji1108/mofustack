# 同じ講座を4言語で編集する

[導入](../README.md) · [English](quickstart.md) · [フォームの状態](forms.md) · [宣言](../examples/workshop/mofu.schema.ts) · [検証仕様](contract.md)

保存済みの定員は12人です。入力欄を空にしたり、`-` まで入力したりしても、その文字列をそのまま表示します。`201` では上限のエラーが出ます。`0032` に直して保存すると、モデルには数値の32が入り、画面にも `32` が戻ります。保存ボタンでは終了日と開始日の関係も検査します。

[![React の編集画面](images/web.png)](../examples/workshop/web/editor.tsx)

| モバイル Web | SwiftUI | Jetpack Compose |
| --- | --- | --- |
| [![モバイル Web の同時エラー](images/mobile-web.png)](images/mobile-web.png) | [![SwiftUI の定員エラー](images/swiftui.png)](images/swiftui.png) | [![Compose の定員エラー](images/compose.png)](images/compose.png) |

3画面とも英語と日本語を切り替えられます。「保存」はサンプル内のモデル更新です。端末への永続化、ネットワーク送信、アカウントはありません。以下はリポジトリ直下で `npm ci` した後の手順です。生成物は同梱してあり、宣言を変えたら `npm run generate` で更新します。

## React

[編集フォーム](../examples/workshop/web/editor.tsx) · [プレビュー](../examples/workshop/web/poster.tsx) · [操作テスト](../examples/workshop/web/smoke.mjs)

```sh
npm ci --prefix examples/workshop/web
npm run web
```

表示された `127.0.0.1` の URL を開きます。フォームの入力を変えると、右のプレビューも更新されます。`Ctrl+C` で終了します。

```tsx
const [editor, setEditor] = useState(() => EventForm.edit(initial))
const capacity = editor.field('capacity')
const error = capacity.issues[0]

return <input aria-label="Seats" aria-invalid={!!error} value={capacity.value}
  onChange={e => setEditor(editor.set('capacity', e.currentTarget.value))} />
```

[React の制御入力](https://react.dev/reference/react-dom/components/input) の値を文字列で保ちます。`const next = editor.commit()` を `setEditor(next)` に渡します。成功時は `next.saved` に確定した値が入り、失敗時には最初の `issue.path` を使ってフォーカスを移します。`EventForm.fields.capacity.validate(text)` は単一項目の即時チェックに使えます。画面では関連する日付も検査するため、全体の結果を各フィールドへ振り分けます。

```sh
# ローカルの Google Chrome または Playwright の Chromium
npm run test:web

# 3エンジンを専用ディレクトリに入れて実行する場合
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.build/browsers"
examples/workshop/web/node_modules/.bin/playwright-core install chromium firefox webkit
for engine in chromium firefox webkit
do
  BROWSER="$engine" npm run test:web || exit 1
done
```

テストは各エンジンで幅1,280、390、320 CSS pxを使います。3項目の同時エラー、保存失敗時のフォーカス、翻訳、定員の正規化、絵文字を含む長さ制限、取り消し、横スクロールの有無を確認します。スクリーンショットは `.build/ui` に入ります。アプリとは別に[検証用のバンドル](../tests/browser.mjs)を作り、各エンジンで4言語と同じ入力と出力を照合します。実際の編集画面用バンドルから絵文字の照合表が除かれることも検査します。

## SwiftUI

[画面](../examples/workshop/swiftui/WorkshopEditor.swift) · [Xcode プロジェクト](../examples/workshop/swiftui/WorkshopEditor.xcodeproj) · [XCTest](../examples/workshop/swiftui/EditorUITests.swift)

```swift
@State private var editor = EventForm.edit(sample)

// body 内
TextField("Seats", text: $editor.draft.capacity)
if let issue = EventForm.Fields.capacity.issues(in: editor.issues).first {
    Text(issue.message(.ja))
}
```

[State](https://developer.apple.com/documentation/swiftui/state) に生成された構造体を持ち、[TextField](https://developer.apple.com/documentation/swiftui/textfield) へ直接バインドします。`try editor.commit()` は `Event` を返し、入力欄を確定した表記に揃えます。失敗時の型は `MofuValidationError` なので、`catch` で `error.issues` にアクセスできます。

Xcode から `WorkshopEditor` スキームを選ぶか、以下で実行します。テストは自分で作成した一時シミュレーターに限定し、終了後にその端末を削除します。テストの画像は `.build/ui/DerivedData/Logs/Test` の `.xcresult` に残ります。

```sh
open examples/workshop/swiftui/WorkshopEditor.xcodeproj
npm run test:swiftui
```

既定の機種は iPhone 17 です。別の機種を使う場合は `xcrun simctl list devicetypes` の名前を `IOS_DEVICE_TYPE` に指定します。Xcode と互換性のある iOS ランタイムが必要です。

## Jetpack Compose

[画面](../examples/workshop/compose/src/main/kotlin/dev/mofustack/editor/MainActivity.kt) · [Gradle 構成](../examples/workshop/compose/build.gradle.kts) · [計装テスト](../examples/workshop/compose/src/androidTest/kotlin/dev/mofustack/editor/EditorTest.kt)

```kt
val capacity = rememberTextFieldState(saved.capacity.toString())
val draft = EventForm(saved).copy(capacity = capacity.text.toString())
val editor = remember(saved, draft) { EventForm.edit(saved, draft) }
val issues = remember(editor) { editor.issues }
val error = EventForm.Fields.capacity.issuesIn(issues).firstOrNull()
```

[TextFieldState](https://developer.android.com/develop/ui/compose/text/user-input) が選択範囲と変換中の文字を管理します。上は定員だけの例です。実際の画面は全項目の状態から `EventForm` を組み立て、`editor.commit().onSuccess { … }` で確定した `saved` と `draft` を画面に戻します。`rememberSaveable` と Saver で Activity 再生成も試せます。

Android Studio で `examples/workshop/compose` を開けます。コマンドでは JDK、Gradle、Android SDK 37.1、`adb`、API 26 以降のテスト用エミュレーターを使います。SDK の場所は `ANDROID_HOME` または同ディレクトリの `local.properties` に設定します。

```sh
gradle -p examples/workshop/compose assembleDebug
adb devices
# 起動済みテスト用エミュレーターの ID に置き換える
ANDROID_SERIAL=emulator-5554 npm run test:compose
```

指定した端末に `local.mofustack.editor` とそのテスト APK がインストールされます。実機や他のエミュレーターは対象にしません。テストでは不正値で保存できないこと、取り消し、日本語のエラー、修正後の保存、画面再作成後の値を確認します。

## Rust

[コマンドラインの編集例](../examples/workshop/rust/main.rs) · [ネストした値のテスト](../tests/direct/main.rs)

```sh
mkdir -p .build
rustc --edition 2024 -D warnings examples/workshop/rust/main.rs -o .build/workshop
.build/workshop --ja - 201 0032
```

引数を1回ずつの編集として適用します。最初の2回は標準エラー出力に `type.integer`、`integer.maximum` と日本語の説明が出ます。最後の入力で保存が成功し、標準出力の末尾が `32` になります。最後が `201` なら終了値は1です。Cargo と JSON ライブラリは不要です。

```rust
let mut editor = EventForm::edit(current);
editor.draft.capacity = raw;
if let Err(error) = EventForm::CAPACITY.validate(&editor.draft.capacity) {
    show(&error.issues);
}
let checked = editor.commit()?;
```

`editor.commit()` は成功時に確定したモデルへの参照を返し、失敗時は入力と保存済みの値を保持します。編集状態を持たない CLI では `draft.validate()` で下書きを借用し、最後に `draft.validated()` へ所有権を渡す方法もあります。

## 部分更新とアプリ固有の検査

全言語で同じ [Workshop](../examples/workshop/mofu.schema.ts) を使うテストを用意しています。`sessions[0].speakers[0].name` のような深いエラー、変更禁止項目、明示的な null、日付の片側だけを変えた場合の再検査まで含みます。

| 言語 | メモを明示的に消す | 独自エラーを定員に付ける |
| --- | --- | --- |
| [TypeScript](../tests/workshop.test.ts) | `WorkshopPatch.applyTo(current, { notes: null })` | `Event.fields.capacity.issue('app.room', 'Room full')` |
| [Swift](../tests/direct/main.swift) | `try WorkshopPatch(notes: .value(nil)).applying(to: current)` | `Event.Fields.capacity.issue("app.room")` |
| [Kotlin](../tests/direct/Main.kt) | `WorkshopPatch(notes = MofuField.Value(null)).applyTo(current)` | `Event.Fields.capacity.issue("app.room")` |
| [Rust](../tests/direct/main.rs) | `WorkshopPatch { notes: MofuField::Value(None), ..Default::default() }.apply_to(current)?` | `Event::CAPACITY.issue("app.room")` |

Rust の `apply_to(current)` は元のモデルを消費します。失敗後も元のモデルを残すときは `apply_to(current.clone())` を使えます。

`code` は表示文と分けて扱います。独自チェックはホスト言語で書き、スキーマ共有が必要な検証は [共通の宣言とテスト](contract.md) に置きます。
