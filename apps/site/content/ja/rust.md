# Rust

生成したクレートを使い、フィールドを借用して検証し、確定時に下書きを消費してモデルを取得します。

## ローカル依存を追加する [#setup]

[Event と EventForm](/docs/generate#model) を生成します。Rust 1.88 以降のパッケージで Cargo.toml からの相対パスを指定します。生成したクレートは `mofu-schema` に依存します。未公開なので、`patch` でソースの場所を伝えます。

```toml
[dependencies]
mofu-models = { path = "generated" }

[patch.crates-io]
mofu-schema = { path = "../native/rust" }
```

## 編集して検証する [#edit]

```rust
use mofu_models::{Event, EventForm, MofuValidationError};

fn main() -> Result<(), MofuValidationError> {
    let event = Event {
        title: "Print club".into(),
        capacity: 12,
    }.validated()?;
    let mut draft = EventForm::from(event);
    draft.capacity = "-".into();
    assert!(EventForm::CAPACITY.validate(&draft.capacity).is_err());

    draft.capacity = "0032".into();
    let saved = draft.validated()?;
    println!("{}", saved.capacity); // 32
    Ok(())
}
```

`src/main.rs` に保存して `cargo run` を実行します。失敗時に下書きを残す場合は、先に `draft.validate()` で借用して検証し、消費してよいときに `validated()` を呼びます。

## エラーを読む [#issues]

`MofuIssue` のような共通の型は、生成したクレートからも読み込めます。検証失敗時には `error.issues` を確認します。定員のエラーは `Event::CAPACITY.issues_in(&error.issues)` で取得できます。パスとコードは [TypeScript のエラー](/docs/errors)と共通です。

## 生成した Cargo 設定を使う [#json]

`codecs: false` なら Serde への依存はありません。JSON が有効な場合は `mofu-schema` が `serde_json` に `float_roundtrip` を指定します。[倍精度数の往復](/benchmarks#precision)に必要な設定です。保存済みモデルには `Event::restore(&value)` を使います。
