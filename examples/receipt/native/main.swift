import Foundation
import MofuSchema

let receipt = try Receipt(
    id: ReceiptId("DCB5F442-705A-4EAA-9786-E18F08344AB9"),
    title: "é", seats: 0, balance: .min, sequence: .max,
    reference: .init("100000000000000000000000000000000000007"),
    price: .init("125.5"), ratio: 0, paid: false,
    day: "2028-03-01", opens: "09:00",
    createdAt: .init("2028-03-01T08:00:00.123456789+09:00"),
    ticket: Data([0, 255, 128])
).validated()

var form = ReceiptForm(receipt)
form.price = "125.555"
let issues = ReceiptForm.Fields.price.validate(form.price)
precondition(issues.first?.code == "decimal.scale")
precondition(issues.first?.path == [.key("price")])
precondition(issues.first?.limit == 2)
let rounded = try MofuDecimal<_24, _2>.rounded(form.price, .halfEven)
precondition(rounded.description == "125.56")
form.price = "125.500"
form.opens = "09:00:00"
form.ratio = "-0.0"
form.createdAt = "2028-02-29T23:00:00.123456789Z"
let saved = try form.validated()
precondition(saved.sameValue(as: receipt))
precondition(saved.sequence == UInt64.max && saved.price.unscaled.description == "12550")
precondition(saved.id.rawValue == "dcb5f442-705a-4eaa-9786-e18f08344ab9")

let update = ReceiptPatch(title: "e\u{0301}", paid: true, memo: .value(nil))
let changed = try update.applying(to: saved)
let delta = try ReceiptPatch.diff(from: saved, to: changed)
precondition(delta == update)
precondition(changed.changedFields(from: receipt) == ["title", "paid", "memo"])
precondition(!Receipt.Fields.memo.sameValue(.missing, .value(nil)))
precondition(!Receipt.Fields.title.sameValue("é", "e\u{0301}"))
precondition(Receipt.Fields.opens.sameValue("09:00", "09:00:00"))
// A missing memo comes before null, then text in the order of its code points.
let memos: [MofuField<String?>] = [.value("🐾"), .value("\u{FF01}"), .value(nil), .missing]
let sorted = memos.map { memo in
    var copy = receipt
    copy.memo = memo
    return copy
}.sorted(by: Receipt.OrderBy.memo).map(\.memo)
precondition(sorted == memos.reversed())
let before = try MofuInstant(seconds: -1, nanoseconds: 999_999_999)
precondition(before.description == "1969-12-31T23:59:59.999999999Z")
precondition(before.exactEpochMilliseconds == nil && before.floorEpochMilliseconds == -1)
precondition((try? MofuInstant(epochMilliseconds: .min)) == nil)
precondition((try? MofuInstant(epochMilliseconds: .max)) == nil)
precondition((try? MofuInstant(seconds: -1, nanoseconds: -1)) == nil)
precondition((try? MofuDecimal<_24, _2>(unscaled: saved.price.unscaled)) == saved.price)
form.ticket[0] = 88
precondition(receipt.ticket[0] == 0)
print("Receipt \(saved.price) at \(saved.createdAt)")
