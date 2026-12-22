# API reference

The public functions and methods for declaring models, parsing input, converting values, and editing records.

## Schema builders [#builders]

Import these builders from `@mofustack/schema`. Chained methods return a new declaration.

| Builder | Accepted values |
| --- | --- |
| `text()` · `boolean()` | Valid Unicode text or a boolean, respectively. |
| `integer()` · `int32()` · `uint32()` | Safe JavaScript integers, with optional 32-bit range restrictions. |
| `int64()` · `uint64()` · `bigInteger()` | A bigint. The first two require a signed or unsigned 64-bit value. |
| `number()` | Finite binary64. |
| `decimal(p, s)` | Decimal strings. Precision 1–1,000 and scale 0–p. |
| `date()` · `time()` · `dateTime()` | Calendar date, local clock time, or UTC date and time. |
| `instant()` | A timestamp with a known offset and up to nine fractional digits. |
| `email()` · `url()` · `hostname()` · `ipv4()` | Portable ASCII address formats. |
| `uuid()` · `ulid()` · `slug()` | Hyphenated UUID, 26-character ULID, or URL slug. |
| `emoji(options?)` | One Unicode emoji. Optional `allowUnqualified` accepts listed alternative forms. |
| `base64()` · `bytes()` | Standard Base64 text or a Uint8Array. |
| `enumOf(...values)` | One of the specified strings. For native generation use lowerCamelCase or uppercase codes like USD. The JSON value keeps its spelling. |
| `array(item)` · `object(shape)` | An ordered array or an object with exactly the declared keys and optional omissions. |
| `variant(tag, cases)` | A tagged union of object schemas. |

## Rules and reuse [#rules]

| Method | Effect |
| --- | --- |
| `.min(n)` · `.max(n)` | Inclusive numeric bounds or limits on length. Decimal bounds are strings. Wide integer bounds are bigint. |
| `.positive()` · `.nonnegative()` | An integer of at least 1 or 0, respectively. |
| `.length(n)` · `.nonempty()` | Exact length or a minimum length of one. |
| `.trimmed()` · `.startsWith(s)` · `.endsWith(s)` · `.includes(s)` | Text checks that preserve the input. |
| `.brand(name)` | A nominal ID for a text schema. |
| `.optional()` · `.nullable()` · `.default(v)` | Allow omission, allow null, or fill an absent field with an immutable default. |
| `.pick(...keys)` · `.omit(...keys)` · `.extend(shape)` | Select keys, exclude keys, or add new fields. |
| `.partial()` | An object patch. `applyTo(current, changes)` checks the merged record. |
| `.compare(a, op, b)` | A field comparison. The issue points to `a`. |

## Parsing and inference [#parse]

| API | Result |
| --- | --- |
| `Input<typeof S>` · `Infer<typeof S>` | Input and validated output types. |
| `S.create(value)` · `S.parse(value)` | Check typed or unknown input. Throw `ValidationError` on failure. |
| `S.safeParse(value)` · `S.validate(value)` | A result with `success`, or an issue list. |
| `S.output` | A parser for complete records, with defaulted fields required. |
| `S.fields.key` · `S.shape.key` | A field parser with a path, or the reusable field declaration. |
| `S.refine(predicate, issue)` | Local validation after parsing. The code starts with `app.`. |
| `formatIssue(issue, locale)` | Localized text. Use `en`, `ja`, or a custom message map. |

## Conversions and changes [#convert]

| API | Result |
| --- | --- |
| `json(S)` · `json(S.output)` | A [JSON codec](/docs/json). `JsonInput` and `JsonOutput` describe the wire types. |
| `codec(S, options)` | A checked local conversion with `decode`, `encode`, and optional `equals`. |
| `normalizeText(raw, ...steps)` | Run `trim`, `asciiLower`, and `asciiUpper` in the requested order. |
| `toSafeNumber(n)` · `roundDecimal(raw, scale, mode)` | A checked integer conversion or an explicit rounding operation. |
| `unscaled(d)` · `fromUnscaled(n, p, s)` | Exact conversion between a decimal and its integer coefficient. |
| `epochNanoseconds(t)` · `fromEpochNanoseconds(n)` | Exact conversion between an instant and a bigint. |
| `toDate(t)` · `fromDate(d)` | A JavaScript Date conversion. Sub-millisecond precision needs an explicit floor option. |
| `sameValue(S, a, b)` · `changedFields(S, a, b)` | Compare validated meanings or list changed top-level keys. |
| `compareValues(S, a, b)` · `orderBy(S, key)` | Compare scalar values or get a comparator for validated models. |
| `diff(Patch, before, after)` | A validated [partial update](/docs/updates) or an error for a change it cannot express. |

## Forms [#forms]

`form(Model, ...keys)` comes from `@mofustack/forms`. `from` converts a saved value to a draft. `edit` and `create` start an [editor](/docs/form-state). `set`, `unset`, `update`, `touch`, `report`, `reset`, and `commit` return new states. `draft`, `field(key)`, `issues`, `result`, `changedFields`, and `saved` expose each stage.
