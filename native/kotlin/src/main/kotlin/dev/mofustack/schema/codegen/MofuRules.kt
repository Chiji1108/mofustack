package dev.mofustack.schema.codegen

import dev.mofustack.schema.*
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.json.*
import java.math.BigInteger

/** The rules that a schema can give to a field. */
@MofuCodegenApi
public object MofuRules {
    public fun text(
        min: Long? = null, max: Long? = null, format: MofuFormat? = null, tests: List<MofuTextTest> = emptyList(),
    ): MofuTextRule = MofuTextRule(min, max, format) { value -> tests.firstNotNullOfOrNull { it.violation(value) } }

    // Apps without this rule can leave the table of emoji out.
    public fun emoji(allowUnqualified: Boolean = false): MofuTextRule = MofuTextRule(null, null, null) { value ->
        if (Emoji.matches(value, allowUnqualified)) null else MofuIssue("format.emoji")
    }

    public fun integer(min: Long? = null, max: Long? = null): MofuRule<Long> = IntegerRule(min, max)

    public fun number(min: Double? = null, max: Double? = null): MofuRule<Double> = NumberRule(min, max)

    public fun boolean(): MofuRule<Boolean> = BooleanRule

    public fun int64(min: Long? = null, max: Long? = null): MofuRule<Long> =
        ExactRule(min, max) { wide(it, "int64.range", String::toLongOrNull) }

    public fun uint64(min: ULong? = null, max: ULong? = null): MofuRule<ULong> =
        ExactRule(min, max) { wide(it, "uint64.range", String::toULongOrNull) }

    public fun bigInteger(min: String? = null, max: String? = null): MofuRule<BigInteger> =
        ExactRule(min?.toBigInteger(), max?.toBigInteger()) { wide(it, "integer.syntax", String::toBigIntegerOrNull) }

    public fun <T : MofuDecimal<T>> decimal(
        type: MofuDecimalType<T>, min: String? = null, max: String? = null,
    ): MofuRule<T> = ExactRule(
        min?.let { type.parse(it).getOrThrow() }, max?.let { type.parse(it).getOrThrow() },
        "decimal.minimum", "decimal.maximum", padded = false, key = { it.value }, read = type::parse,
    )

    public fun instant(): MofuRule<MofuInstant> = ExactRule(null, null, padded = false, read = MofuInstant::parse)

    public fun bytes(min: Long? = null, max: Long? = null): MofuRule<MofuBytes> = BytesRule(min, max)

    /** Any generated type. */
    public fun <T> model(type: MofuType<T>): MofuRule<T> = type.rule

    private fun <T : Any> wide(text: String, range: String, convert: (String) -> T?): Result<T> {
        if (!canonicalInteger.matches(text)) return failure("integer.syntax")
        return convert(text)?.let { Result.success(it) } ?: failure(range)
    }
}

/** A check on literal text. None of these runs an expression from the schema. */
@MofuCodegenApi
public class MofuTextTest private constructor(
    private val code: String, private val expected: String?, private val passes: (String) -> Boolean,
) {
    internal fun violation(value: String) = if (passes(value)) null else MofuIssue(code, expected = expected)

    public companion object {
        public fun trimmed(): MofuTextTest = MofuTextTest("text.trimmed", null, MofuText::isTrimmed)
        public fun startsWith(text: String): MofuTextTest = MofuTextTest("text.startsWith", text) { it.startsWith(text) }
        public fun endsWith(text: String): MofuTextTest = MofuTextTest("text.endsWith", text) { it.endsWith(text) }
        public fun includes(text: String): MofuTextTest = MofuTextTest("text.includes", text) { text in it }
    }
}

private fun textDescriptor(name: String) = PrimitiveSerialDescriptor(name, PrimitiveKind.STRING)

@MofuCodegenApi
public class MofuTextRule internal constructor(
    private val min: Long?, private val max: Long?, private val format: MofuFormat?,
    private val test: (String) -> MofuIssue?,
) : MofuRule<String>() {
    /** The first rule that the text breaks. */
    internal fun violation(value: String): MofuIssue? {
        val count = codePoints(value) ?: return MofuIssue("text.unicode")
        violation(count, min, max, "text.minLength", "text.maxLength")?.let { return it }
        if (format != null && !format.accepts(value)) return MofuIssue("format." + format.wire)
        return test(value)
    }

    /** Null if half of a surrogate pair is missing. JSON and other platforms cannot hold such text. */
    private fun codePoints(text: String): Int? {
        var count = 0
        var i = 0
        while (i < text.length) {
            val c = text[i++]
            if (c.isSurrogate() && (!c.isHighSurrogate() || i == text.length || !text[i++].isLowSurrogate())) return null
            count++
        }
        return count
    }

    /** Identifiers store one spelling of formats that ignore case. */
    internal fun canonical(value: String) = format?.canonical(value) ?: value

    override fun check(value: String, issues: MutableList<MofuIssue>) {
        violation(value)?.let(issues::add)
    }

    override fun key(value: String): Any = format?.key(value) ?: value

    override fun read(input: Input, issues: MutableList<MofuIssue>): String? =
        input.text(issues)?.let { accept(it, issues) }

    override fun write(value: String): JsonElement = JsonPrimitive(value)
}

internal class BrandRule<T : MofuBrand>(
    name: String, private val text: MofuTextRule, private val wrap: (String) -> T,
) : MofuRule<T>() {
    override val descriptor: SerialDescriptor = textDescriptor(name)

    /** Its text was checked when it was made. */
    override fun check(value: T, issues: MutableList<MofuIssue>) {}

    override fun key(value: T): Any = text.key(value.value)

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? =
        text.read(input, issues)?.let { wrap(text.canonical(it)) }

    override fun write(value: T): JsonElement = text.write(value.value)
}

internal class EnumRule<T : MofuEnum>(name: String, private val values: List<T>) : MofuRule<T>() {
    override val descriptor: SerialDescriptor = textDescriptor(name)

    override fun check(value: T, issues: MutableList<MofuIssue>) {}

    override fun key(value: T): Any = value.wire

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? {
        val text = input.text(issues) ?: return null
        values.firstOrNull { it.wire == text }?.let { return it }
        issues += MofuIssue("enum.value", expected = values.joinToString { it.wire })
        return null
    }

    override fun write(value: T): JsonElement = JsonPrimitive(value.wire)
}

private val canonicalInteger = Regex("0|-?[1-9][0-9]*")
private val integerText = Regex("-?[0-9]+")
private val numberText = Regex("-?[0-9]+(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")

/** An integer that JavaScript and JSON numbers hold exactly. */
private class IntegerRule(private val min: Long?, private val max: Long?) : MofuRule<Long>() {
    override fun check(value: Long, issues: MutableList<MofuIssue>) {
        when {
            value !in -9_007_199_254_740_991L..9_007_199_254_740_991L -> issues += MofuIssue("integer.unsafe")
            min != null && value < min -> issues += MofuIssue("integer.minimum", limit = min)
            max != null && value > max -> issues += MofuIssue("integer.maximum", limit = max)
        }
    }

    override fun key(value: Long): Any = value

    override fun parse(text: String): Result<Long> = when {
        text.isEmpty() -> failure("required")
        !integerText.matches(text) -> failure("type.integer")
        else -> text.toLongOrNull()?.let { Result.success(it) } ?: failure("integer.unsafe")
    }

    override fun read(input: Input, issues: MutableList<MofuIssue>): Long? {
        val n = input.number()?.takeIf { it % 1.0 == 0.0 } ?: return input.mismatch("type.integer", issues)
        return accept(n.toLong(), issues)
    }

    override fun write(value: Long): JsonElement = JsonPrimitive(value)
}

/** A finite binary64 number. */
private class NumberRule(private val min: Double?, private val max: Double?) : MofuRule<Double>() {
    override fun check(value: Double, issues: MutableList<MofuIssue>) {
        when {
            !value.isFinite() -> issues += MofuIssue("type.number")
            min != null && value < min -> issues += MofuIssue("number.minimum", limit = min)
            max != null && value > max -> issues += MofuIssue("number.maximum", limit = max)
        }
    }

    // Boxed numbers tell -0.0 from 0.0.
    override fun key(value: Double): Any = value.unsigned()

    override fun parse(text: String): Result<Double> = when {
        text.isEmpty() -> failure("required")
        !numberText.matches(text) -> failure("type.number")
        else -> text.toDoubleOrNull()?.let { Result.success(it.unsigned()) } ?: failure("type.number")
    }

    override fun read(input: Input, issues: MutableList<MofuIssue>): Double? {
        val n = input.number() ?: return input.mismatch("type.number", issues)
        return accept(n.unsigned(), issues)
    }

    override fun write(value: Double): JsonElement = JsonPrimitive(value)

    private fun Double.unsigned() = if (this == 0.0) 0.0 else this
}

private object BooleanRule : MofuRule<Boolean>() {
    override fun check(value: Boolean, issues: MutableList<MofuIssue>) {}

    override fun key(value: Boolean): Any = value

    override fun read(input: Input, issues: MutableList<MofuIssue>): Boolean? =
        (input.raw as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull ?: input.mismatch("type.boolean", issues)

    override fun write(value: Boolean): JsonElement = JsonPrimitive(value)
}

/** A value that JSON carries as text, because its numbers lose digits. */
private class ExactRule<T : Comparable<T>>(
    private val min: T?, private val max: T?,
    private val low: String = "wide.minimum", private val high: String = "wide.maximum",
    /** Whether an input may have extra zeros that JSON may not. */
    private val padded: Boolean = true,
    private val key: (T) -> Any = { it },
    private val read: (String) -> Result<T>,
) : MofuRule<T>() {
    override fun check(value: T, issues: MutableList<MofuIssue>) {
        when {
            min != null && value < min -> issues += MofuIssue(low, exactLimit = min.toString())
            max != null && value > max -> issues += MofuIssue(high, exactLimit = max.toString())
        }
    }

    override fun key(value: T): Any = key.invoke(value)

    override fun parse(text: String): Result<T> {
        if (text.isEmpty()) return failure("required")
        if (!padded) return read(text)
        if (!integerText.matches(text)) return failure("integer.syntax")
        val digits = text.removePrefix("-").trimStart('0')
        return read(if (digits.isEmpty()) "0" else if (text.startsWith('-')) "-$digits" else digits)
    }

    override fun read(input: Input, issues: MutableList<MofuIssue>): T? {
        val text = input.text(issues) ?: return null
        return read(text).fold({ accept(it, issues) }, {
            issues += it.issues
            null
        })
    }

    override fun write(value: T): JsonElement = JsonPrimitive(value.toString())
}

/** Binary data. JSON carries it as Base64. */
private class BytesRule(private val min: Long?, private val max: Long?) : MofuRule<MofuBytes>() {
    override fun check(value: MofuBytes, issues: MutableList<MofuIssue>) {
        violation(value.size, min, max, "bytes.minLength", "bytes.maxLength")?.let(issues::add)
    }

    override fun key(value: MofuBytes): Any = value

    override fun read(input: Input, issues: MutableList<MofuIssue>): MofuBytes? {
        val text = input.text(issues) ?: return null
        return MofuBytes.fromBase64(text).fold({ accept(it, issues) }, {
            issues += it.issues
            null
        })
    }

    override fun write(value: MofuBytes): JsonElement = JsonPrimitive(value.toBase64())
}
