# Kotlin

JVM アプリや Android アプリで、データクラスと文字列の下書きを使います。

## Models.kt を追加する [#setup]

[Event と EventForm](/docs/generate#model) を生成し、`generated/Models.kt` を Kotlin のソースセットに入れます。例は既定のパッケージ名です。`kotlinPackage` を指定した場合は import を変更してください。

## コピーに入力を保持する [#edit]

```kotlin
import dev.mofustack.generated.*

fun main() {
    val event = Event(title = "Print club", capacity = 12).validated().getOrThrow()
    val typing = EventForm(event).copy(capacity = "-")
    val issue = EventForm.Fields.capacity.validate(typing.capacity).single()
    check(issue.code == "type.integer")

    val saved = typing.copy(capacity = "0032").validated().getOrThrow()
    println(saved.capacity) // 32
}
```

Compose の状態に `EventForm` を持たせます。`onValueChange` で `draft = draft.copy(capacity = it)` と代入すると、数値としては未完成のマイナス記号だけでも表示できます。

## 検証に失敗した場合 [#issues]

`validate()` はエラー一覧を返します。`Event.Fields.capacity.issuesIn(issues)` で項目を絞れます。`validated()` の戻り値は `Result` です。画面では失敗を処理して下書きを残します。この例では正しいと分かっている入力にだけ `getOrThrow()` を使っています。

## JSON を有効にする [#json]

`codecs: true` の場合は `kotlinx-serialization-json` をアプリに追加します。新規入力は `Json.decodeFromString(Event, text)` で読み込みます。アプリに `plugin.serialization` を適用すると、`Json.decodeFromString<Event>(text)` や、自分の `@Serializable` クラスの中でも生成モデルを使えます。保存済みの `JsonElement` は `Event.restore(element)` で読み取れます。生成ファイルとライブラリのバージョンを合わせて管理してください。
