package dev.mofustack.schema

import dev.mofustack.schema.codegen.MofuCodegenApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

/** Reads and writes a generated type with kotlinx.serialization. It checks every rule both ways. */
public interface MofuCodec<T> : KSerializer<T> {
    @Suppress("UNCHECKED_CAST")
    private val rule get() = (this as MofuType<T>).rule

    override val descriptor: SerialDescriptor get() = rule.descriptor

    override fun serialize(encoder: Encoder, value: T) {
        val json = rule.encode(value)
        if (json is JsonPrimitive) encoder.encodeString(json.content)
        else JsonElement.serializer().serialize(encoder, json)
    }

    override fun deserialize(decoder: Decoder): T =
        rule.decode(JsonElement.serializer().deserialize(decoder), restoring = false)
}

/** The codec of a data class or a sealed interface. */
public interface MofuModelCodec<T> : MofuCodec<T> {
    /** Read input from outside. Missing keys get their defaults. */
    @Suppress("UNCHECKED_CAST")
    public fun parse(json: JsonElement): T = (this as MofuType<T>).rule.decode(json, restoring = false)

    /** Read data that you wrote before. Keys with defaults have to be there. */
    @Suppress("UNCHECKED_CAST")
    public fun restore(json: JsonElement): T = (this as MofuType<T>).rule.decode(json, restoring = true)
}
