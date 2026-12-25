import Foundation
import MofuSchema

struct Success<T: Encodable>: Encodable { let value: T }
struct Failure: Encodable { let issues: [MofuIssue] }

let decoder = JSONDecoder()
let encoder = JSONEncoder()

func run<T: Codable & Equatable>(_ type: T.Type, _ data: Data, restoring: Bool = false) throws -> Data {
    do {
        let decoded = try restoring ? MofuJSON.restore(type, from: data) : MofuJSON.decode(type, from: data)
        if let model = decoded as? any MofuValidatable { precondition(model.validate().isEmpty) }
        let encoded = try encoder.encode(decoded)
        let again = try MofuJSON.restore(type, from: encoded)
        precondition(decoded == again)
        return try encoder.encode(Success(value: decoded))
    } catch let error as MofuValidationError {
        return try encoder.encode(Failure(issues: error.issues))
    }
}

// Only test transport uses JSON. The form receives ordinary native text controls.
func form<T: Encodable>(_ data: Data, _ build: ([String: String]) throws -> T) throws -> Data {
    let input = try decoder.decode([String: String].self, from: data)
    do {
        return try encoder.encode(Success(value: try build(input)))
    } catch let error as MofuValidationError {
        return try encoder.encode(Failure(issues: error.issues))
    }
}

// Decode only the test transport so a temporarily invalid typed model can be edited.
struct ScheduleInput: Decodable {
    struct Period: Decodable {
        let startsOn: String
        let endsOn: String
    }
    let startsOn: String
    let endsOn: String
    let periods: [Period]
}

func schedule(_ data: Data) throws -> Data {
    let raw = try decoder.decode(ScheduleInput.self, from: data)
    let model = Schedule(startsOn: raw.startsOn, endsOn: raw.endsOn, periods: raw.periods.map {
        SchedulePeriodsItem(startsOn: $0.startsOn, endsOn: $0.endsOn)
    })
    let direct = model.validate()
    do {
        let decoded = try decoder.decode(Schedule.self, from: data)
        precondition(direct.isEmpty && decoded == model)
    } catch let error as MofuValidationError {
        precondition(!direct.isEmpty && direct == error.issues)
    }
    return try run(Schedule.self, data)
}

if CommandLine.arguments[1] == "TextCases" {
    let raw = "\u{0085} Aßİé🐾 \u{3000}"
    precondition(MofuText.normalize(raw, .trim, .asciiLower) == "aßİé🐾")
    precondition(MofuText.normalize("bß", .asciiUpper) == "Bß")
    let a = try TextCases(slot: Slot("09:00"), tags: [LabelId("é")])
    let b = try TextCases(slot: Slot("09:00:00"), tags: [LabelId("e\u{301}")])
    precondition(a.changedFields(from: b) == ["tags"])
    precondition(Set([a.tags![0], b.tags![0]]).count == 2)
    precondition(TextCases.Fields.sock.validate("no").first?.message(.ja) == "「🐾」で始めてください。")
    precondition(Visibility.allCases.map(\.rawValue) == ["private", "team", "public"])
    precondition(Set([Answer.none, .boolean(AnswerBoolean(value: true)), .none]).count == 2)
    precondition(Set([ReceiptPatch(memo: .value(nil)), ReceiptPatch(), ReceiptPatch()]).count == 2)
    let error = ExactValues.Fields.bounded.validate(Int64.max).first
    precondition(error?.message(.ja) == "9007199254740993以下で入力してください。")
    for value in [Double.nan, Double.infinity, -Double.infinity] {
        do {
            _ = try encoder.encode(ReceiptPatch(ratio: value))
            fatalError("Invalid number encoded")
        } catch let failure as MofuValidationError {
            precondition(failure.issues.first?.code == "type.number")
        }
    }
}

func conversions(_ input: Data) throws -> Data {
    let parts = try decoder.decode([String].self, from: input)
    let raw = parts[1]
    if parts[0] == "instant" {
        let time = try MofuInstant(raw)
        let floor = time.floorEpochMilliseconds
        let restored = try MofuInstant(epochMilliseconds: floor)
        return try encoder.encode([time.exactEpochMilliseconds.map(String.init) ?? "-", String(floor), restored.description])
    }

    func check<T: CustomStringConvertible>(
        _ round: (String, MofuRounding) throws(MofuValidationError) -> T
    ) -> [String] {
        var results: [String] = []
        for mode in [MofuRounding.halfEven, .halfAway, .truncate] {
            do { results.append(try round(raw, mode).description) }
            catch { results.append(error.issues[0].code) }
        }
        return results
    }

    let a = check(MofuDecimal<_24, _2>.rounded) + check(MofuDecimal<_5, _2>.rounded)
    let b = check(MofuDecimal<_2, _2>.rounded) + check(MofuDecimal<_3, _0>.rounded)
    return try encoder.encode(a + b)
}

while let line = readLine() {
    let input = Data(line.utf8)
    let response: Data
    switch CommandLine.arguments[1] {
    case "Conversions": response = try conversions(input)
    case "Profile": response = try run(Profile.self, input)
    case "Channel": response = try run(Channel.self, input)
    case "TextCases": response = try run(TextCases.self, input)
    case "Avatar": response = try run(Avatar.self, input)
    case "Reaction": response = try run(Reaction.self, input)
    case "Receipt": response = try run(Receipt.self, input)
    case "ReceiptPatch": response = try run(ReceiptPatch.self, input)
    case "ReceiptId": response = try run(ReceiptId.self, input)
    case "Journal": response = try run(Journal.self, input)
    case "StoredJournal": response = try run(Journal.self, input, restoring: true)
    case "Wallet": response = try run(Wallet.self, input)
    case "WalletPatch": response = try run(WalletPatch.self, input)
    case "WalletForm":
        response = try form(input) { v in
            precondition(v.isEmpty)
            let model = try WalletForm().validated()
            precondition(model == Wallet() && model.cutoff == Wallet.Defaults.cutoff)
            return model
        }
    case "Ledger": response = try run(Ledger.self, input)
    case "LedgerForm":
        response = try form(input) { v in
            let model = try LedgerForm(balance: v["balance"]!, sequence: v["sequence"]!, code: v["code"]!,
                fee: v["fee"]!, ceiling: v["ceiling"]!, at: v["at"]!, until: v["until"]!).validated()
            let saved = try LedgerForm(model).validated()
            precondition(saved == model && saved.sameValue(as: model))
            return model
        }
    case "ExactValues": response = try run(ExactValues.self, input)
    case "ValueRange": response = try run(ValueRange.self, input)
    case "ProfilePatch": response = try run(ProfilePatch.self, input)
    case "Roster": response = try run(Roster.self, input)
    case "Visibility": response = try run(Visibility.self, input)
    case "Settings": response = try run(Settings.self, input)
    case "SettingsPatch": response = try run(SettingsPatch.self, input)
    case "WireCases": response = try run(WireCases.self, input)
    case "Event": response = try run(Event.self, input)
    case "MemberId": response = try run(MemberId.self, input)
    case "Member": response = try run(Member.self, input)
    case "Invitation": response = try run(Invitation.self, input)
    case "Venue": response = try run(Venue.self, input)
    case "Answer": response = try run(Answer.self, input)
    case "Schedule": response = try schedule(input)
    case "Session": response = try run(Session.self, input)
    case "Workshop": response = try run(Workshop.self, input)
    case "WorkshopPatch": response = try run(WorkshopPatch.self, input)
    case "ContactMethod": response = try run(ContactMethod.self, input)
    case "ContactList": response = try run(ContactList.self, input)
    case "Range": response = try run(Range.self, input)
    case "Formats": response = try run(Formats.self, input)
    case "Limits": response = try run(Limits.self, input)
    case "LimitsForm":
        response = try form(input) { values in
            let model = try LimitsForm(low: values["low"]!, high: values["high"]!, fee: values["fee"]!).validated()
            let restored = try LimitsForm(model).validated()
            precondition(restored == model)
            return model
        }
    case "Quote": response = try run(Quote.self, input)
    case "EventForm":
        response = try form(input) { values in
            try EventForm(title: values["title"]!, email: values["email"]!, capacity: values["capacity"]!,
                          startsOn: values["startsOn"]!, endsOn: values["endsOn"]!).validated()
        }
    case "QuoteForm":
        response = try form(input) { values in
            try QuoteForm(amount: values["amount"]!, ceiling: values["ceiling"]!,
                          seats: values["seats"]!, label: values["label"]!).validated()
        }
    default: fatalError("Unknown model")
    }
    print(String(decoding: response, as: UTF8.self))
}
