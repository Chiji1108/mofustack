# mofu-schema

The Rust models that [Mofu Schema](https://mofustack.dev) generates from a TypeScript declaration use this crate. It holds the types they share, such as `MofuIssue`, `MofuInstant` and `MofuDecimal`, and the checks behind each field.

You rarely add it yourself. `mofu generate` writes a crate that depends on the matching version and exports these types.

```toml
[dependencies]
mofu-models = { path = "generated" }
```

If you set `rustCrate: null` and include `models.rs` as a module, add `mofu-schema` with the version named in the second line of that file. Turn off the default features if you generate with `codecs: false`. That removes `serde_core` and `serde_json`.

The `codegen` module is for generated code only. It can change with every release.

## License

MIT. The table of emoji comes from Unicode data under the Unicode License v3.
