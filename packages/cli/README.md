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

Swift apps can include `Models.swift` directly. Kotlin/JVM apps use `Models.kt` with kotlinx.serialization JSON. Rust apps can use `mofu-models = { path = "generated" }` in Cargo dependencies. This private local crate configures round-trip floating point parsing when required. Set `codecs: false` for direct validation without any JSON dependencies in the generated code.

To include editor types, export the models and form declarations from one entry file and set `schema: 'mofu.forms.ts'`. The checkout includes the full configuration guide in `docs/contract.md`.

## License

MIT. You may use, modify and distribute the code that `mofu generate` writes, including the helpers copied into it, under any terms and without the MIT notice. Generated files that contain the emoji table must keep their Unicode license notice.
