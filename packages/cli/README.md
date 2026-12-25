# Mofu CLI

Generate native models and validators from named TypeScript schema exports. This local preview requires Node.js 24.12 or later. Install the local `@mofustack/schema` archive and the `@mofustack/cli` archive as a development tool. Run the CLI on trusted inputs. It executes the configuration and schema modules. They load the same way in ESM and CommonJS projects, and a relative import of `order.ts` can be written `./order` or `./order.js`.

## Try it

In a new project with those dependencies installed, run the following commands.

```sh
npm exec --offline -- mofu init
npm exec --offline -- mofu generate
npm exec --offline -- mofu generate --check
```

If you already have a schema file, skip initialization. Put named exports in `mofu.schema.ts` and use `mofu.config.ts` to choose your targets.

```ts
import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  outDir: './generated',
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
})
```

`generate --check` reports missing or stale outputs without writing files. Include it in CI alongside the TypeScript type checker.

Generated files hold your models. They use one library for each language, which your app adds once.

| Target | File | Library |
| --- | --- | --- |
| Swift | `Models.swift` | `MofuSchema`, a Swift package |
| Kotlin | `Models.kt` | `dev.mofustack:mofu-schema` |
| Rust | `models.rs` and `Cargo.toml` | `mofu-schema`, already named in the generated manifest |

Give the library the version of this CLI. The second line of each generated file names it. A Rust app only needs `mofu-models = { path = "generated" }` in its Cargo dependencies. Set `codecs: false` for models without JSON support.

To include editor types, export the models and form declarations from one entry file and set `schema: 'mofu.forms.ts'`. The checkout includes the full configuration guide in `docs/contract.md`.

## License

MIT. You may use, modify and distribute the code that `mofu generate` writes under any terms and without the MIT notice. The library that the code uses is MIT itself. Its table of emoji comes from Unicode data under the Unicode License.
