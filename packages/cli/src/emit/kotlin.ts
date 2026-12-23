import { canonical, textTests } from './text.js'
import { comparators } from './order.js'
import { equality } from './equality.js'
import type { Scalar } from '@mofustack/schema/ir'
import {
  boundedDecimal, bounds, control, core, decimalName, enumMember, indent, patchFields, quote, snakeCase, stringLiteral, upperFirst, type BackendOptions,
  type NativeForm, type NativeModel, type NativeObject, type Value,
} from './model.js'

const keywords = new Set(('as break class continue do else false for fun if in interface is null object ' +
  'package return super this throw true try typealias typeof val var when while').split(' '))
const id = (name: string) => keywords.has(name) ? '\u0060' + name + '\u0060' : name

function typeName(v: Value): string {
  switch (v.kind) {
    case 'text': return 'String'
    case 'number': return 'Double'
    case 'integer':
    case 'int64': return 'Long'
    case 'uint64': return 'ULong'
    case 'bigInteger': return 'java.math.BigInteger'
    case 'decimal': return decimalName(v)
    case 'instant': return 'MofuInstant'
    case 'bytes': return 'MofuBytes'
    case 'boolean': return 'Boolean'
    case 'variant':
    case 'brand':
    case 'enum':
    case 'object': return v.name
    case 'array': return `List<${typeName(v.items)}>`
    case 'nullable':
    case 'optional': return typeName(v.inner) + '?'
    case 'presence': return `MofuField<${typeName(v.inner)}>`
  }
}

function double(n: number) {
  return /[.e]/.test(String(n)) ? String(n) : n + '.0'
}

function rule(v: Value, codecs: boolean): string {
  const [min, max] = bounds(v)
  const bound = (x: number) => v.kind === 'number' ? double(x) : x + 'L'
  const args = [
    min === undefined ? '' : `min = ${bound(min)}`, max === undefined ? '' : `max = ${bound(max)}`,
    v.kind === 'text' && v.format ? `format = ${quote(v.format)}` : '',
    v.kind === 'text' ? textTests(v, 'kotlin') : '',
  ].filter(Boolean).join(', ')
  switch (v.kind) {
    case 'enum':
    case 'object':
    case 'variant':
    case 'brand': {
      const check = v.kind === 'object' || v.kind === 'variant' ? '{ it.validate() }' : '{ emptyList() }'
      const read = `{ ${v.name}.read(it) }`
      return `MofuRule<${v.name}>(check = ${check}${codecs ? ', read = ' + read : ''})`
    }
    case 'int64':
    case 'uint64':
    case 'bigInteger': {
      const conversion = v.kind === 'int64' ? 'toLong' : v.kind === 'uint64' ? 'toULong' : 'toBigInteger'
      const bound = (n?: string) => n === undefined ? 'null' : `${quote(n)}.${conversion}()`
      const range = v.kind === 'bigInteger' ? 'integer.syntax' : v.kind + '.range'
      return `mofuWide(${bound(v.minimum)}, ${bound(v.maximum)}, ${quote(range)}) { it.${conversion}OrNull() }`
    }
    case 'instant': return `mofuExact(${typeName(v)}::parse)`
    case 'decimal': {
      if (!boundedDecimal(v)) return `mofuExact(${typeName(v)}::parse)`
      const bound = (s?: string) => s === undefined ? 'null' : quote(s)
      const check = `mofuDecimalBounds(${bound(v.minimum)}, ${bound(v.maximum)}) { it.value }`
      return `mofuExact(${typeName(v)}::parse, ${check})`
    }
    case 'bytes': return `mofuBytes(${args})`
    case 'text':
    case 'boolean':
    case 'integer':
    case 'number': return `MofuRules.${v.kind}(${args})`
    case 'array': return `${rule(v.items, codecs)}.array(${args})`
    case 'nullable':
    case 'optional':
    case 'presence': return `${rule(v.inner, codecs)}.${v.kind}()`
  }
}

function encode(v: Value, ref: string): string {
  switch (v.kind) {
    case 'variant':
    case 'object': return `${ref}.toJson()`
    case 'brand': return `JsonPrimitive(${ref}.value)`
    case 'enum': return `JsonPrimitive(${ref}.wire)`
    case 'bytes': return `JsonPrimitive(${ref}.toBase64())`
    case 'instant':
    case 'decimal':
    case 'int64':
    case 'uint64':
    case 'bigInteger': return `JsonPrimitive(${ref}.toString())`
    case 'text':
    case 'boolean':
    case 'number':
    case 'integer': return `JsonPrimitive(${ref})`
    case 'nullable': return `${ref}?.let { ${encode(v.inner, 'it')} } ?: JsonNull`
    case 'array': return `JsonArray(${ref}.map { ${encode(v.items, 'it')} })`
    case 'optional':
    case 'presence': throw new Error('Presence is only valid on object fields.')
  }
}

const enumName = (s: string) => snakeCase(enumMember(s)).toUpperCase()

function literal(type: Value, value: Scalar): string {
  if (value === null) return 'null'
  if (type.kind === 'nullable') return literal(type.inner, value)
  if (typeof value === 'number') return type.kind === 'number' ? double(value) : value + 'L'
  if (typeof value === 'boolean') return String(value)
  switch (type.kind) {
    case 'int64': return value === '-9223372036854775808' ? 'Long.MIN_VALUE' : value + 'L'
    case 'uint64': return value + 'uL'
    case 'bigInteger': return `java.math.BigInteger(${quote(value)})`
    case 'decimal':
    case 'instant': return `${typeName(type)}.parse(${quote(value)}).getOrThrow()`
    case 'enum': return type.name + '.' + enumName(value)
    default: return stringLiteral(value, 'kotlin')
  }
}

function defaults(model: NativeObject) {
  const entries = model.fields.flatMap(f => f.fallback === undefined ? [] :
    [`val ${id(f.name)}: ${typeName(f.type)} = ${literal(f.type, f.fallback)}`])
  return entries.length && `object ${model.defaultsName} {
${indent(entries.join('\n'))}
}`
}

function params(model: NativeObject, form?: NativeForm) {
  return model.fields.map(f => {
    const fallback = form?.textFields.has(f.name) && f.type.kind === 'optional' ? ' = ""'
      : f.fallback !== undefined ? ` = ${model.name}.${model.defaultsName}.${id(f.name)}`
      : f.type.kind === 'optional' ? ' = null' : f.type.kind === 'presence' ? ' = MofuField.Missing' : ''
    const type = form?.textFields.has(f.name) ? 'String' : typeName(f.type)
    return `val ${id(f.name)}: ${type}${fallback},`
  }).join('\n')
}

function fieldsFor(model: NativeObject, codecs: boolean, form?: NativeForm) {
  const properties = model.fields.map(f => {
    let expr: string
    if (form) {
      const field = `${model.name}.Fields.${id(f.name)}`
      if (form.textFields.has(f.name)) {
        const { kind, blank } = control(f)
        const convert = kind === 'instant' || kind === 'decimal' ? typeName(core(f.type)) + '::parse' : 'MofuControls::' + kind
        expr = `MofuControl(${field}${blank ? ', blank = MofuRead(null)' : ''}, convert = ${convert})`
      } else expr = field
    } else {
      const same = equality(f.type, 'kotlin')
      expr = `MofuProperty(${quote(f.name)}, ${rule(f.type, codecs)})${same ? ' ' + same : ''}`
    }
    return `val ${id(f.name)} = ${expr}`
  })
  return `object Fields {
${indent(properties.join('\n'))}
}`
}

function comparisons(model: NativeObject) {
  const params = model.operands.map(i => `v${i}: ${typeName(core(model.fields[i]!.type))}?`)
  const checks = model.checks.map(({ left, right, op, format, code }) => {
    const a = model.fields[left]!, b = model.fields[right]!
    const normalize = (ref: string) => format === 'time' || format === 'dateTime'
      ? `MofuFormats.${format}Key(${ref})` : format === 'folded' ? ref + '.lowercase()'
        : format === 'decimal' ? ref + '.unscaled' : ref
    const valid = `${normalize('v' + left)} ${op} ${normalize('v' + right)}`
    return `if (v${left} != null && v${right} != null && !(${valid})) {
    add(MofuIssue(${quote(code)}, listOf(MofuPathPart.Key(${quote(a.name)})), other = ${quote(b.name)}))
}`
  })
  return `internal fun comparisons(${params.join(', ')}): List<MofuIssue> = buildList {
${indent(checks.join('\n'))}
}`
}

function compareCall(model: NativeObject, wire: boolean, form?: NativeForm) {
  const args = model.operands.map(i => {
    const f = model.fields[i]!
    const value = wire || form?.textFields.has(f.name) ? `v${i}?.value` : `v${i}`
    return f.type.kind === 'presence' ? value + '?.orNull()' : value
  })
  const call = `${model.name}.comparisons(\n${indent(args.join(',\n'))},\n)`
  return wire ? `input.append(${call})` : `issues += ${call}`
}

function applyPatch(model: NativeObject) {
  if (!model.patchOf) return ''
  const lines = patchFields(model).map(f => {
    const key = id(f.name)
    if (f.type.kind === 'presence' || f.type.kind === 'nullable') {
      const value = f.type.kind === 'presence' ? 'change' : 'change.value'
      return `${key} = when (val change = this.${key}) {
    MofuField.Missing -> current.${key}
    is MofuField.Value -> ${value}
},`
    }
    return `${key} = this.${key} ?: current.${key},`
  })
  const name = model.patchOf.name
  return `fun applyTo(current: ${name}): Result<${name}> = current.copy(
${indent(lines.join('\n'))}
).validated()`
}

function diff(model: NativeObject) {
  if (!model.patchOf) return ''
  const name = model.patchOf.name
  const writable = new Set(model.fields.map(f => f.name))
  const checks: string[] = []
  for (const field of model.patchOf.fields) {
    const key = id(field.name)
    const missing = field.type.kind === 'presence' ? `after.${key} == MofuField.Missing`
      : field.type.kind === 'optional' ? `after.${key} == null` : undefined
    const excluded = !writable.has(field.name)
    if (excluded || missing) {
      const test = `${quote(field.name)} in changed` + (excluded ? '' : ' && ' + missing)
      const code = excluded ? 'patch.excluded' : 'patch.unset'
      checks.push(`if (${test}) add(${name}.Fields.${key}.issue("${code}"))`)
    }
  }
  const errors = checks.length ? `
    val issues = buildList {
${indent(checks.join('\n'), 8)}
    }
    if (issues.isNotEmpty()) return Result.failure(MofuValidationException(issues))` : ''
  const assignments = patchFields(model).map(f => {
    const key = id(f.name)
    const value = f.type.kind === 'nullable' ? `MofuField.Value(after.${key})` : `after.${key}`
    const none = f.type.kind === 'nullable' || f.type.kind === 'presence' ? 'MofuField.Missing' : 'null'
    return `${key} = if (${quote(f.name)} in changed) ${value} else ${none},`
  })
  return `fun diff(before: ${name}, after: ${name}): Result<${model.name}> {
    before.validated().exceptionOrNull()?.let { return Result.failure(it) }
    after.validated().exceptionOrNull()?.let { return Result.failure(it) }
    val changed = after.changedFields(before).toSet()${errors}
    return Result.success(${model.name}(
${indent(assignments.join('\n'), 8)}
    ))
}`
}

function changes(model: NativeObject) {
  const checks = model.fields.map(f => {
    const name = id(f.name)
    return `if (!Fields.${name}.sameValue(this@${model.name}.${name}, other.${name})) add(${quote(f.name)})`
  })
  return `fun sameValueAs(other: ${model.name}): Boolean = changedFields(other).isEmpty()

fun changedFields(other: ${model.name}): List<String> = buildList {
${indent(checks.join('\n'))}
}`
}

function validated(name: string) {
  return `fun validated(extra: (${name}) -> List<MofuIssue> = { emptyList() }): Result<${name}> =
    mofuValidated(this, validate(), extra)`
}

function validation(model: NativeObject, form?: NativeForm) {
  const lines = ['val issues = mutableListOf<MofuIssue>()']
  const args = model.fields.map((f, i) => {
    const key = id(f.name)
    if (form?.textFields.has(f.name)) {
      lines.push(`val v${i} = Fields.${key}.read(this.${key}, issues)`)
      return `${key} = (v${i} ?: return null).value,`
    }
    lines.push(model.operands.includes(i)
      ? `val v${i} = Fields.${key}.checked(this.${key}, issues)`
      : `issues += Fields.${key}.validate(this.${key})`)
    return `${key} = this.${key},`
  })
  if (model.checks.length) lines.push(compareCall(model, false, form))
  if (!form) return `fun validate(): List<MofuIssue> {
${indent(lines.join('\n'))}
    return issues
}

${validated(model.name)}`
  return `private fun evaluate(issues: MutableList<MofuIssue>): ${model.name}? {
${indent(lines.slice(1).join('\n'))}
    if (issues.isNotEmpty()) return null
    return ${model.name}(
${indent(args.join('\n'), 8)}
    )
}

override fun validate(): List<MofuIssue> = buildList { evaluate(this) }

override fun changedFields(saved: ${model.name}): List<String>? = validated().getOrNull()?.changedFields(saved)

companion object {
    fun edit(saved: ${model.name}, draft: ${form.name} = ${form.name}(saved)) =
        MofuEditor(saved, draft, ::${form.name})
}

override fun validated(extra: (${model.name}) -> List<MofuIssue>): Result<${model.name}> {
    val issues = mutableListOf<MofuIssue>()
    val model = evaluate(issues) ?: return Result.failure(MofuValidationException(issues))
    return mofuValidated(model, issues, extra)
}`
}

// The serialization plugin finds the companion through this annotation. Without the plugin, a lookup
// by type fails with instructions instead of writing the Kotlin constant names of an enum.
const serializable = (name: string, codecs: boolean) => codecs ? `@Serializable(with = ${name}.Companion::class)\n` : ''

function codec(name: string, read: string, comparisons = '') {
  const extra = comparisons ? comparisons + '\n\n' : ''
  return `companion object : KSerializer<${name}> {
${indent(extra)}    override val descriptor = JsonObject.serializer().descriptor

    override fun serialize(encoder: Encoder, value: ${name}) =
        JsonObject.serializer().serialize(encoder, value.toJson())

    override fun deserialize(decoder: Decoder): ${name} =
        parse(JsonElement.serializer().deserialize(decoder))

    fun parse(json: JsonElement): ${name} = mofuDecode(json, ::read)

    /** Read a saved model without filling missing defaults. */
    fun restore(json: JsonElement): ${name} = mofuDecode(json, ::read, restoring = true)

    internal fun read(input: MofuInput): MofuRead<${name}>? {
        val fields = input.fields() ?: return null
${indent(read, 8)}
    }
}`
}

function wire(model: NativeObject, compare: string) {
  const { name, fields } = model
  const reads = fields.map((f, i) => {
    const fallback = f.fallback === undefined ? '' : `, ${model.defaultsName}.${id(f.name)}`
    return `val v${i} = Fields.${id(f.name)}.read(fields${fallback})`
  })
  reads.push(`fields.checkKeys(${fields.map(f => quote(f.name)).join(', ')})`)
  if (model.checks.length) reads.push(compareCall(model, true))
  const args = fields.map((f, i) => `${id(f.name)} = (v${i} ?: return null).value,`)
  const write = fields.map(f => {
    const ref = `this@${name}.${id(f.name)}`
    const key = quote(f.name)
    if (f.type.kind === 'optional') return `${ref}?.let { put(${key}, ${encode(f.type.inner, 'it')}) }`
    if (f.type.kind === 'presence') {
      return `if (${ref} is MofuField.Value) put(${key}, ${encode(f.type.inner, ref + '.value')})`
    }
    return `put(${key}, ${encode(f.type, ref)})`
  })
  const read = `${reads.join('\n')}
return MofuRead(${name}(
${indent(args.join('\n'))}
))`
  return `fun toJson(): JsonObject = buildJsonObject {
    val issues = this@${name}.validate()
    if (issues.isNotEmpty()) throw MofuValidationException(issues)
${indent(write.join('\n'))}
}

${codec(name, read, compare)}`
}

function variant(model: Extract<NativeModel, { kind: 'variant' }>, codecs: boolean, packageName: string) {
  const { name, cases, tag } = model
  const taken = new Set([name, 'Boolean', 'Companion', 'List', 'Result', 'Encoder', 'Decoder', 'KSerializer', 'JsonObject', 'JsonElement'])
  const types = cases.map(c => {
    let type = upperFirst(c.name)
    if (type.startsWith('Mofu')) type = 'Case' + type
    while (taken.has(type)) type += 'Case'
    taken.add(type)
    return type
  })
  const qualified = (ref: string) => taken.has(ref) ? packageName + '.' + ref : ref
  const variants = cases.map((c, i) => c.model
    ? `data class ${types[i]}(val value: ${qualified(c.model)}) : ${name}`
    : `data object ${types[i]} : ${name}`)
  const checks = cases.map((c, i) => c.model ? `is ${types[i]} -> value.validate()` : `${types[i]} -> emptyList()`)
  const decode = cases.map((c, i) => c.model
    ? `${quote(c.name)} -> ${qualified(c.model)}.read(fields.payload(${quote(tag)}))?.let { MofuRead(${types[i]}(it.value)) }`
    : `${quote(c.name)} -> {
    fields.checkKeys(${quote(tag)})
    MofuRead(${types[i]})
}`)
  const encode = cases.map((c, i) => `${c.model ? 'is ' : ''}${types[i]} -> buildJsonObject {
    put(${quote(tag)}, ${quote(c.name)})${c.model ? '\n    for ((key, entry) in value.toJson()) put(key, entry)' : ''}
}`)
  const read = `val discriminator = fields[${quote(tag)}]
val label = discriminator.text()?.value ?: return null
return when (label) {
${indent(decode.join('\n'))}
    else -> { discriminator.issue("variant.tag", ${quote(cases.map(c => c.name).join(', '))}); null }
}`
  const extra = codecs ? `\n\nfun toJson(): JsonObject = when (this) {
${indent(encode.join('\n'))}
}

${codec(name, read)}` : ''
  return `${serializable(name, codecs)}sealed interface ${name} {
${indent(variants.join('\n'))}

    fun sameValueAs(other: ${name}): Boolean = when (this) {
${indent(cases.map((c, i) => c.model
  ? `is ${types[i]} -> other is ${types[i]} && value.sameValueAs(other.value)`
  : `${types[i]} -> other === ${types[i]}`).join('\n'), 8)}
    }

    fun validate(): List<MofuIssue> = when (this) {
${indent(checks.join('\n'), 8)}
    }

${indent(validated(name) + extra)}
}`
}

export function kotlin(model: NativeModel, { codecs, ordering, kotlinPackage }: BackendOptions): string {
  const { name } = model
  switch (model.kind) {
    case 'enum': {
      const values = model.values.map(s => `${enumName(s)}(${quote(s)})`).join(',\n')
      const extra = codecs ? `;

    companion object : KSerializer<${name}> {
        override val descriptor = kotlinx.serialization.descriptors.PrimitiveSerialDescriptor(
            ${quote(name)}, kotlinx.serialization.descriptors.PrimitiveKind.STRING,
        )

        override fun serialize(encoder: Encoder, value: ${name}) = encoder.encodeString(value.wire)

        override fun deserialize(decoder: Decoder): ${name} =
            mofuDecode(JsonElement.serializer().deserialize(decoder), ::read)

        internal fun read(input: MofuInput): MofuRead<${name}>? =
            input.enumeration(entries) { it.wire }
    }` : ','
      return `${serializable(name, codecs)}enum class ${name}(val wire: String) {\n${indent(values)}${extra}\n}`
    }
    case 'variant': return variant(model, codecs, kotlinPackage)
    case 'brand': {
      const normalize = canonical(model.rule.format, 'kotlin')
      const extra = codecs ? `\n\n        override val descriptor = kotlinx.serialization.descriptors.PrimitiveSerialDescriptor(
            ${quote(name)}, kotlinx.serialization.descriptors.PrimitiveKind.STRING,
        )

        override fun serialize(encoder: Encoder, value: ${name}) = encoder.encodeString(value.value)

        override fun deserialize(decoder: Decoder): ${name} =
            mofuDecode(JsonElement.serializer().deserialize(decoder), ::read)

        internal fun read(input: MofuInput): MofuRead<${name}>? =
            rule.read(input)?.let { MofuRead(${name}(it.value${normalize})) }` : ''
      return `${serializable(name, codecs)}@JvmInline
value class ${name} private constructor(val value: String) {
    companion object${codecs ? ' : KSerializer<' + name + '>' : ''} {
        private val rule = ${rule(model.rule, codecs)}

        fun validate(value: String): List<MofuIssue> = rule.check(value)

        fun parse(value: String): Result<${name}> {
            val issues = validate(value)
            return if (issues.isEmpty()) Result.success(${name}(value${normalize}))
                else Result.failure(MofuValidationException(issues))
        }${extra}
    }
}`
    }
    case 'object':
    case 'form': {
      const form = model.kind === 'form' ? model : undefined
      const base = model.kind === 'form' ? model.model : model
      const from = form ? `constructor(value: ${base.name}) : this(
${indent(base.fields.map(f => {
  const format = !form.textFields.has(f.name) ? '' : control(f).blank ? '?.toString().orEmpty()' : '.toString()'
  return `${id(f.name)} = value.${id(f.name)}${format},`
}).join('\n'))}
)` : ''
      const checks = [base.checks.length && comparisons(base), !form && diff(base)].filter(Boolean).join('\n\n')
      const companion = codecs ? wire(base, checks) : checks && `companion object {\n${indent(checks)}\n}`
      const body = [from, !form && defaults(base), fieldsFor(base, codecs, form), validation(base, form), !form && changes(base), !form && ordering && comparators(base, 'kotlin', id),
        !form && applyPatch(base), !form && companion].filter(Boolean)
      return `${form ? '' : serializable(name, codecs)}data class ${name}(
${indent(params(base, form))}
)${form ? ` : MofuDraft<${base.name}>` : ''} {
${indent(body.join('\n\n'))}
}`
    }
  }
}
