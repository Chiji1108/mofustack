# Schema IR

The versioned intermediate representation describes portable rules independently of a language or storage system.

## Build and check IR [#create]

```ts
import { integer, object } from '@mofustack/schema'
import { parseIR, toIR } from '@mofustack/schema/ir'

const Seat = object({ number: integer().positive() })
const ir = toIR({ Seat })
const restored = parseIR(JSON.parse(JSON.stringify(ir)))
console.log(restored.version) // 3
```

`toIR` reads named declarations. `parseIR` checks an unknown document. The CLI accepts a `.ir.json` file as its schema input. Open [Schema IR in the playground](/playground?view=ir) to inspect the representation.

## Read version 3 [#format]

`models` lists named declarations. A field records its type, presence, constraints, and any default. `ref` names another model. `patchOf` identifies the base of a partial update. `inputs` lists text controls for exported forms. Wide integer bounds and decimal defaults use strings.

## Keep versions separate [#versions]

The IR version describes the document format. It does not assign application data versions, database columns, or Protobuf field numbers. An emoji rule also records its Unicode version. The reader rejects unsupported versions.

## What stays in the application [#boundary]

Rendering, user-defined callbacks, and custom conversion functions stay in the application. JSON Schema describes the wire data. Use Schema IR when the target must reproduce Mofu rules and error codes.
