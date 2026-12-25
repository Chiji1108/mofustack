# Rust

Use the generated crate, borrow a field for validation, then consume the draft to get a checked model.

## Add a path dependency [#setup]

Generate [Event and EventForm](/docs/generate#model). In a package for Rust 1.88 or later, add this dependency relative to your Cargo.toml. The generated crate depends on `mofu-schema`. The patch names the source checkout, because that crate is unpublished.

```toml
[dependencies]
mofu-models = { path = "generated" }

[patch.crates-io]
mofu-schema = { path = "../native/rust" }
```

## Edit and validate [#edit]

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

Save this file as `src/main.rs` and run `cargo run`. If saving fails and you need the draft again, first call `draft.validate()` by reference. Only call `validated()` when you are ready to consume it.

## Read an issue [#issues]

The generated crate also exports shared types such as `MofuIssue`. Inspect `error.issues` on validation failure. Use `Event::CAPACITY.issues_in(&error.issues)` to read errors for the capacity field. The paths and codes match the [TypeScript errors](/docs/errors).

## Keep the generated Cargo settings [#json]

`codecs: false` needs no Serde dependency. With JSON enabled, `mofu-schema` requests `serde_json` with `float_roundtrip`. This matters for [binary64 values](/benchmarks#precision). Use `Event::restore(&value)` for a complete stored model.
