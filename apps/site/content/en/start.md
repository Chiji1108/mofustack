# Get started

Build a small profile, catch an invalid birthday, and inspect the Swift model in your browser.

## Open the editor [#try]

Open [Playground](/playground?example=profile&view=validate). The schema and input stay in your browser. The editor already provides the Mofu builders. Replace the declaration with this one.

```ts
const Profile = object({
  name: text().min(1).max(50),
  birthday: date().optional(),
})
```

## Check an input [#check]

Select **Validate** and paste this JSON into the input editor.

```json
{
  "name": "Ada",
  "birthday": "2027-02-29"
}
```

The issue at `["birthday"]` has the code `format.date`. Change the year to `2028`. The date now passes. Remove the key entirely and the result has only a name. Set it to `null` and you get `not_nullable`.

## Inspect a native model [#generate]

Select **Swift**. Find `public var birthday: String?`. Delete `.optional()` from the declaration. The question mark disappears. Select **Kotlin**, **Rust**, or **Types** to see the same change in another language.

Download `mofu.schema.ts` from the declaration pane to get a file with imports and named exports for the [CLI](/docs/generate). The copy button preserves the exact text you typed.

## Run from a local checkout [#local]

The packages are unpublished. If you have the source tree, use Node.js 24.12 or later and npm. Run these commands at its root.

```bash
npm ci
npm run demo
npm run demo:receipt
npm run demo:workshop
```

The first demo checks a profile. The others show exact values and form edits. For a separate local app, run these commands in the same shell. Keep the archives for offline reinstalls.

```bash
npm run build
root="$PWD"
mkdir my-app && cd my-app
npm init -y
npm pkg set type=module
npm pack --offline --silent "$root/packages/schema"
npm install --offline ./mofustack-schema-*.tgz
```

Enable `strict` and `exactOptionalPropertyTypes` in your TypeScript project. The [Schema guide](/docs/schema) uses this local package. Add [Forms](/docs/forms) or the [CLI](/docs/generate) when you need them.
