import com.google.protobuf.ByteString
import com.google.protobuf.NullValue
import com.google.protobuf.Timestamp
import com.google.protobuf.UnknownFieldSet
import dev.mofustack.interop.ReceiptChange
import dev.mofustack.interop.ReceiptRow
import dev.mofustack.interop.Transfer
import dev.mofustack.interop.v2.Transfer as TransferV2
import dev.mofustack.receipts.*
import dev.mofustack.schema.*
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import java.io.File
import java.nio.ByteBuffer
import java.sql.DriverManager
import java.sql.ResultSet

private fun ResultSet.readReceipt(): Receipt {
    fun text(name: String): String = checkNotNull(getString(name)) { name }
    fun integer(name: String): Long = getLong(name).also { check(!wasNull()) { name } }
    val sequence = checkNotNull(getBytes("sequence"))
    check(sequence.size == 8)
    val memo = getString("memo")
    val presence = when (integer("memo_present")) {
        0L -> { check(memo == null); MofuField.Missing }
        1L -> MofuField.Value(memo)
        else -> error("Invalid memo presence")
    }
    val paid = integer("paid")
    check(paid == 0L || paid == 1L)
    val row = Receipt(
        id = ReceiptId.parse(text("id")).getOrThrow(),
        title = text("title"),
        seats = integer("seats"),
        balance = integer("balance"),
        sequence = ByteBuffer.wrap(sequence).long.toULong(),
        reference = text("reference").toBigInteger(),
        price = MofuDecimal24x2.parse(text("price")).getOrThrow(),
        currency = ReceiptCurrency.entries.single { it.wire == text("currency") },
        ratio = getDouble("ratio").also { check(!wasNull()) },
        paid = paid == 1L,
        day = text("day"),
        opens = text("opens"),
        createdAt = MofuInstant.parse(text("created_at")).getOrThrow(),
        ticket = MofuBytes.of(checkNotNull(getBytes("ticket"))),
        memo = presence,
    ).validated().getOrThrow()
    check(row.id.value == text("id") && row.reference.toString() == text("reference"))
    check(row.price.toString() == text("price") && row.createdAt.toString() == text("created_at"))
    return row
}

private fun MofuInstant.timestamp(): Timestamp =
    Timestamp.newBuilder().setSeconds(seconds).setNanos(nanoseconds).build()

// Java represents uint64 as the two's-complement bits of a long. No numeric cast via Double.
private fun Receipt.toProto(): ReceiptRow {
    validated().getOrThrow()
    return ReceiptRow.newBuilder()
        .setId(id.value).setTitle(title).setSeats(seats)
        .setBalance(balance).setSequence(sequence.toLong())
        .setReference(reference.toString()).setPrice(price.toString()).setCurrency(currency.wire)
        .setRatio(ratio).setPaid(paid).setDay(day).setOpens(opens)
        .setCreatedAt(createdAt.timestamp()).setTicket(ByteString.copyFrom(ticket.toByteArray()))
        .also { out ->
            when (val field = memo) {
                MofuField.Missing -> Unit
                is MofuField.Value -> field.value?.let(out::setMemo) ?: out.setMemoNull(NullValue.NULL_VALUE)
            }
        }.build()
}

private fun ReceiptPatch.toProto(): ReceiptChange {
    validated().getOrThrow()
    val out = ReceiptChange.newBuilder()
    title?.let(out::setTitle)
    seats?.let(out::setSeats)
    balance?.let(out::setBalance)
    sequence?.let { out.sequence = it.toLong() }
    reference?.let { out.reference = it.toString() }
    price?.let { out.price = it.toString() }
    currency?.let { out.currency = it.wire }
    ratio?.let(out::setRatio)
    paid?.let(out::setPaid)
    day?.let(out::setDay)
    opens?.let(out::setOpens)
    createdAt?.let { out.createdAt = it.timestamp() }
    ticket?.let { out.ticket = ByteString.copyFrom(it.toByteArray()) }
    when (val field = memo) {
        MofuField.Missing -> Unit
        is MofuField.Value -> field.value?.let(out::setMemo) ?: out.setMemoNull(NullValue.NULL_VALUE)
    }
    return out.build()
}

// These are transport test fixtures. An application must never send them.
private fun probes(work: File, transfer: Transfer) {
    val first = transfer.getRows(0)
    val invalid = listOf(
        first.toBuilder().clearSeats(),
        first.toBuilder().clearCurrency(),
        first.toBuilder().setSeats(9007199254740992L),
        first.toBuilder().setRatio(Double.NaN),
        first.toBuilder().setRatio(Double.POSITIVE_INFINITY),
        first.toBuilder().setPrice("12.345"),
        first.toBuilder().setReference("+10"),
        first.toBuilder().setCreatedAt(Timestamp.newBuilder().setNanos(-1)),
        first.toBuilder().setCreatedAt(Timestamp.newBuilder().setNanos(1_000_000_000)),
        first.toBuilder().setCreatedAt(Timestamp.newBuilder().setSeconds(253402300800L)),
        first.toBuilder().setMemoNullValue(7),
        first.toBuilder().setCurrency("unknown"),
        first.toBuilder().setTicket(ByteString.copyFrom(ByteArray(4097))),
        first.toBuilder().clearPaid(),
        first.toBuilder().clearTicket(),
    )
    val bad = Transfer.newBuilder().setVersion(1).addAllRows(invalid.map { it.build() }).build()
    work.resolve("invalid.pb").writeBytes(bad.toByteArray())

    val unknown = UnknownFieldSet.newBuilder().addField(120, UnknownFieldSet.Field.newBuilder()
        .addLengthDelimited(ByteString.copyFromUtf8("keep me")).build()).build()
    // A v2 reader can receive a v1 transfer. Neither new field was present on old devices.
    val upgraded = TransferV2.parseFrom(transfer.toByteArray()).toBuilder().setVersion(2).setUnknownFields(unknown)
    val reactions = listOf("👨‍👩‍👧‍👦", "👍🏻", "🐾", "🇯🇵", "1️⃣", "❤️")
    repeat(upgraded.rowsCount) { index ->
        val row = upgraded.getRowsBuilder(index)
        check(!row.hasReaction() && !row.hasReactionNull() && !row.hasPoints())
        when (val choice = index % (reactions.size + 2)) {
            reactions.size -> row.setReactionNull(NullValue.NULL_VALUE)
            reactions.size + 1 -> Unit
            else -> row.setReaction(reactions[choice])
        }
        when (index % 4) {
            0 -> row.setPoints(ULong.MAX_VALUE.toLong())
            1 -> row.setPoints(0L)
            2 -> row.setPoints(9007199254740993L)
        }
    }
    val future = upgraded.build()
    work.resolve("future.pb").writeBytes(future.toByteArray())
    val legacy = Transfer.parseFrom(future.toByteArray())
    check(legacy.unknownFields == unknown)
    check(legacy.getRows(0).unknownFields.hasField(18) && legacy.getRows(0).unknownFields.hasField(20))
    val relayed = legacy.toBuilder().build().toByteArray()
    check(TransferV2.parseFrom(relayed) == future)
    work.resolve("java-relay.pb").writeBytes(relayed)
}

private fun sortedIDs(rows: List<Receipt>) = mapOf(
    "id" to Receipt.OrderBy.id,
    "title" to Receipt.OrderBy.title,
    "seats" to Receipt.OrderBy.seats,
    "balance" to Receipt.OrderBy.balance,
    "sequence" to Receipt.OrderBy.sequence,
    "reference" to Receipt.OrderBy.reference,
    "price" to Receipt.OrderBy.price,
    "currency" to Receipt.OrderBy.currency,
    "ratio" to Receipt.OrderBy.ratio,
    "paid" to Receipt.OrderBy.paid,
    "day" to Receipt.OrderBy.day,
    "opens" to Receipt.OrderBy.opens,
    "createdAt" to Receipt.OrderBy.createdAt,
    "ticket" to Receipt.OrderBy.ticket,
    "memo" to Receipt.OrderBy.memo,
).mapValues { (_, by) -> rows.sortedWith(by).map { it.id.value } }

fun main(args: Array<String>) {
    val work = File(args.single())
    fun archived(name: String) = Json.parseToJsonElement(work.resolve(name).readText()).jsonArray
    val expected = archived("input.json").map(Receipt::restore)
    val incomplete = archived("incomplete.json")
    check(Receipt.restore(incomplete[0]) == expected[0])
    val failure = runCatching { Receipt.restore(incomplete[1]) }.exceptionOrNull()
    check(failure is MofuValidationException)
    val missing = failure.issues.single()
    check(missing.code == "required" && missing.path == listOf(MofuPathPart.Key("currency")))
    val patches = Json.decodeFromString(ListSerializer(ReceiptPatch), work.resolve("patches.json").readText())
    val saves = archived("saves.json").map(Receipt::restore)
    val rows = mutableListOf<Receipt>()
    val samples = Transfer.newBuilder().setVersion(1)
    DriverManager.getConnection("jdbc:sqlite:file:" + work.resolve("a.sqlite").absolutePath + "?mode=ro").use { db ->
        db.createStatement().use { statement ->
            statement.executeQuery("SELECT sqlite_version()").use { cursor ->
                check(cursor.next())
                print("Kotlin · SQLite ${cursor.getString(1)} via JDBC → ")
            }
            statement.executeQuery("SELECT ratio FROM ratio_samples ORDER BY rowid").use { cursor ->
                while (cursor.next()) {
                    val ratio = cursor.getDouble(1)
                    check(!cursor.wasNull())
                    samples.addPatches(ReceiptPatch(ratio = ratio).toProto())
                }
            }
            statement.executeQuery("SELECT * FROM receipts ORDER BY rowid").use { cursor ->
                while (cursor.next()) rows += cursor.readReceipt()
            }
        }
    }
    work.resolve("ratios-kotlin.pb").writeBytes(samples.build().toByteArray())
    check(rows.size == expected.size)
    for ((i, pair) in rows.zip(expected).withIndex()) {
        check(pair.first == pair.second) { "JDBC changed row $i" }
        check(pair.first.ratio.toRawBits() == pair.second.ratio.toRawBits())
    }
    work.resolve("kotlin-order.json").writeText(Json.encodeToString(sortedIDs(rows)))
    var current = rows.first()
    val deltas = Transfer.newBuilder().setVersion(1)
    for ((i, patch) in patches.withIndex()) {
        val next = patch.applyTo(current).getOrThrow()
        check(next == saves[i])
        val delta = ReceiptPatch.diff(current, next).getOrThrow()
        check(delta.applyTo(current).getOrThrow().sameValueAs(next))
        deltas.addPatches(delta.toProto())
        current = next
    }
    work.resolve("kotlin-diffs.pb").writeBytes(deltas.build().toByteArray())
    val transfer = Transfer.newBuilder().setVersion(1)
        .addAllRows(rows.map(Receipt::toProto)).addAllPatches(patches.map(ReceiptPatch::toProto)).build()
    val bytes = transfer.toByteArray()
    check(Transfer.parseFrom(bytes) == transfer)
    check(transfer.rowsList.all { it.hasPaid() && it.hasTicket() && it.hasBalance() })
    check(!transfer.getPatches(0).hasPaid() && transfer.getPatches(4).hasPaid() && !transfer.getPatches(4).paid)
    work.resolve("kotlin.pb").writeBytes(bytes)
    probes(work, transfer)
    println("Protobuf · ${rows.size} rows · ${patches.size} patches · ${bytes.size} bytes")
}
