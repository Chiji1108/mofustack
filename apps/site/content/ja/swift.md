# Swift

Swift 6 で生成した構造体を編集し、入力を検証してから定員を更新します。

## MofuSchema と Models.swift を追加する [#setup]

[Event と EventForm](/docs/generate#model) を生成します。Xcode では *File › Add Package Dependencies › Add Local* でソースのフォルダを選び、`generated/Models.swift` をターゲットに追加します。パッケージの場合は `generated` フォルダの隣に次の `Package.swift` を置きます。Swift 6.1 以降のコンパイラーが必要です。アプリは iOS 13 と macOS 10.15 から動きます。

```swift
// swift-tools-version: 6.1
import PackageDescription

let package = Package(
    name: "MyApp",
    platforms: [.macOS(.v13)],
    dependencies: [.package(name: "mofustack", path: "..")],
    targets: [
        .executableTarget(
            name: "MyApp",
            dependencies: [.product(name: "MofuSchema", package: "mofustack")],
            path: ".",
            sources: ["main.swift", "generated/Models.swift"])
    ]
)
```

## 下書きを編集する [#edit]

`main.swift` に保存し、`swift run` を実行します。

```swift
import MofuSchema

let event = try Event(title: "Print club", capacity: 12).validated()
var draft = EventForm(event)
draft.capacity = "-"
let issue = EventForm.Fields.capacity.validate(draft.capacity).first
precondition(issue?.code == "type.integer")

draft.capacity = "0032"
let saved = try draft.validated()
print(saved.capacity) // 32
```

下書きの定員は String です。SwiftUI の `TextField` には `$draft.capacity` をバインドできます。モデルは `Int64` で保持します。元のイベントの定員は12のままです。モデルは `Hashable` なので `NavigationLink(value:)` や `Set` に渡せます。列挙型の選択肢は `allCases` で並べられます。

## エラーを表示する [#issues]

`event.validate()` ですべてのエラーを取得し、`Event.Fields.capacity.issues(in: issues)` で定員のエラーを選べます。日本語の表示には `issue.message(.ja)` を使います。Unicode の正規化形式が異なる文字列も区別するには `sameValue(as:)` で変更を確認します。

## JSON を読み込む [#json]

`codecs: true` に変更して再生成します。新規入力は `try MofuJSON.decode(Event.self, from: data)`、保存済みモデルは `try MofuJSON.restore(Event.self, from: data)` で読み込みます。復元では既定値のあるフィールドも必須です。
