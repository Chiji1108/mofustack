import dev.mofustack.receipts.*
import dev.mofustack.schema.*

fun main() {
    val ticket = byteArrayOf(0, -1, -128)
    val receipt = Receipt(
        id = ReceiptId.parse("DCB5F442-705A-4EAA-9786-E18F08344AB9").getOrThrow(),
        title = "é", seats = 0, balance = Long.MIN_VALUE, sequence = ULong.MAX_VALUE,
        reference = "100000000000000000000000000000000000007".toBigInteger(),
        price = MofuDecimal24x2.parse("125.5").getOrThrow(), ratio = 0.0, paid = false,
        day = "2028-03-01", opens = "09:00",
        createdAt = MofuInstant.parse("2028-03-01T08:00:00.123456789+09:00").getOrThrow(),
        ticket = MofuBytes.of(ticket),
    ).validated().getOrThrow()

    val form = ReceiptForm(receipt).copy(price = "125.555")
    val issue = ReceiptForm.Fields.price.validate(form.price).single()
    check(issue.code == "decimal.scale" && issue.path == listOf(MofuPathPart.Key("price")) && issue.limit == 2)
    val rounded = MofuDecimal24x2.rounded(form.price, MofuRounding.HALF_EVEN).getOrThrow()
    check(rounded.toString() == "125.56")
    val saved = form.copy(
        price = "125.500", opens = "09:00:00", ratio = "-0.0", createdAt = "2028-02-29T23:00:00.123456789Z",
    ).validated().getOrThrow()
    check(saved.sameValueAs(receipt))
    check(saved.sequence == ULong.MAX_VALUE && saved.price.unscaled.toString() == "12550")
    check(saved.id.value == "dcb5f442-705a-4eaa-9786-e18f08344ab9")

    val patch = ReceiptPatch(title = "e\u0301", paid = true, memo = MofuField.Value(null))
    val changed = patch.applyTo(saved).getOrThrow()
    check(ReceiptPatch.diff(saved, changed).getOrThrow() == patch)
    check(changed.changedFields(receipt) == listOf("title", "paid", "memo"))
    check(!Receipt.Fields.memo.sameValue(MofuField.Missing, MofuField.Value(null)))
    check(Receipt.Fields.opens.sameValue("09:00", "09:00:00"))
    // A missing memo comes before null, then text in the order of its code points.
    val memos = listOf(MofuField.Value("🐾"), MofuField.Value("\uFF01"), MofuField.Value(null), MofuField.Missing)
    val sorted = memos.map { receipt.copy(memo = it) }.sortedWith(Receipt.OrderBy.memo).map { it.memo }
    check(sorted == memos.reversed())
    val before = MofuInstant.ofEpochSecond(-1, 999_999_999).getOrThrow()
    check(before.toString() == "1969-12-31T23:59:59.999999999Z")
    check(before.exactEpochMilliseconds == null && before.floorEpochMilliseconds == -1L)
    check(MofuInstant.ofEpochMilli(Long.MIN_VALUE).isFailure)
    check(MofuInstant.ofEpochMilli(Long.MAX_VALUE).isFailure)
    check(MofuInstant.ofEpochSecond(-1, -1).isFailure)
    check(MofuDecimal24x2.fromUnscaled(saved.price.unscaled).getOrThrow() == saved.price)
    ticket[0] = 88
    saved.ticket.toByteArray()[0] = 88
    check(receipt.ticket.toByteArray()[0] == 0.toByte())
    println("Receipt ${saved.price} at ${saved.createdAt}")
}
