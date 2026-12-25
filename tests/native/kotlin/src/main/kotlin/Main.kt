import dev.mofustack.generated.*
import dev.mofustack.schema.*
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import kotlinx.serialization.serializer
import kotlin.reflect.typeOf

private fun <T> run(model: KSerializer<T>, input: String): JsonObject =
    run(model) { Json.decodeFromString(model, input) }

private fun formInput(input: String) =
    Json.parseToJsonElement(input).jsonObject.mapValues { it.value.jsonPrimitive.content }

private fun <T> run(model: KSerializer<T>, build: () -> T): JsonObject {
    return try {
        val value = build()
        val encoded = Json.encodeToString(model, value)
        check(value == Json.decodeFromString(model, encoded))
        buildJsonObject { put("value", Json.parseToJsonElement(encoded)) }
    } catch (error: MofuValidationException) {
        val issues = error.issues.map { issue ->
            buildJsonObject {
                put("path", JsonArray(issue.path.map {
                    when (it) {
                        is MofuPathPart.Key -> JsonPrimitive(it.name)
                        is MofuPathPart.Index -> JsonPrimitive(it.index)
                    }
                }))
                put("code", issue.code)
                issue.expected?.let { put("expected", it) }
                issue.other?.let { put("other", it) }
                issue.exactLimit?.let { put("exactLimit", it) }
                issue.limit?.let { put("limit", it) }
            }
        }
        buildJsonObject { put("issues", JsonArray(issues)) }
    }
}

private fun schedule(input: String): JsonObject {
    fun JsonObject.date(key: String) = getValue(key).jsonPrimitive.content
    val raw = Json.parseToJsonElement(input).jsonObject
    val periods = raw.getValue("periods").jsonArray.map {
        val period = it.jsonObject
        SchedulePeriodsItem(period.date("startsOn"), period.date("endsOn"))
    }
    val model = Schedule(raw.date("startsOn"), raw.date("endsOn"), periods)
    val direct = run(Schedule) { model.validated().getOrThrow() }
    check(direct == run(Schedule, input))
    return direct
}

// Apps nest models in their own types, and libraries look serializers up by type.
@Serializable
private data class Envelope(val owner: MemberId, val answers: List<Answer>, val visibility: Visibility?)

private inline fun <reified T> lookup(model: KSerializer<T>) {
    check(serializer<T>() === model)
    check(serializer(typeOf<T>()) === model)
    check(serializer(T::class.java) === model)
}

private fun typedChecks() {
    lookup(Profile)
    lookup(ProfilePatch)
    lookup(MemberId)
    lookup(Answer)
    lookup(Visibility)
    val envelope = """{"owner":"10000000-0000-4000-b000-000000000001","answers":[{"kind":"none"}],"visibility":"team"}"""
    check(Json.encodeToString(Json.decodeFromString<Envelope>(envelope)) == envelope)
    val raw = "\u0085 Aßİé🐾 \u3000"
    check(MofuText.normalize(raw, MofuText.TRIM, MofuText.ASCII_LOWER) == "aßİé🐾")
    check(MofuText.normalize("bß", MofuText.ASCII_UPPER) == "Bß")
    val a = TextCases(slot = Slot.parse("09:00").getOrThrow(), tags = listOf(LabelId.parse("é").getOrThrow()))
    val b = TextCases(slot = Slot.parse("09:00:00").getOrThrow(), tags = listOf(LabelId.parse("e\u0301").getOrThrow()))
    check(a.changedFields(b) == listOf("tags"))
    check(TextCases.Fields.sock.validate("no").single().message(MofuLocale.JA) == "「🐾」で始めてください。")
    val error = ExactValues.Fields.bounded.validate(Long.MAX_VALUE).single()
    check(error.message(MofuLocale.JA) == "9007199254740993以下で入力してください。")
    for (value in listOf(Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY)) {
        val result = runCatching { Json.encodeToString(ReceiptPatch, ReceiptPatch(ratio = value)) }
        val e = result.exceptionOrNull()
        check(e is MofuValidationException && e.issues.single().code == "type.number")
    }
}

private fun conversions(line: String): JsonArray {
    val (kind, raw) = Json.parseToJsonElement(line).jsonArray.map { it.jsonPrimitive.content }
    if (kind == "instant") {
        val time = MofuInstant.parse(raw).getOrThrow()
        val floor = time.floorEpochMilliseconds
        val restored = MofuInstant.ofEpochMilli(floor).getOrThrow()
        return JsonArray(listOf(time.exactEpochMilliseconds?.toString() ?: "-", floor.toString(), restored.toString())
            .map(::JsonPrimitive))
    }
    fun <T> check(round: (String, MofuRounding) -> Result<T>) =
        MofuRounding.entries.map { mode ->
            round(raw, mode).fold({ it.toString() }, { (it as MofuValidationException).issues.first().code })
        }
    val values = check(MofuDecimal24x2::rounded) + check(MofuDecimal5x2::rounded) +
        check(MofuDecimal2x2::rounded) + check(MofuDecimal3x0::rounded)
    return JsonArray(values.map(::JsonPrimitive))
}

fun main(args: Array<String>) {
    if (args.single() == "TextCases") typedChecks()
    System.`in`.bufferedReader(Charsets.UTF_8).forEachLine { line ->
        println(when (args.single()) {
            "Conversions" -> conversions(line)
            "Profile" -> run(Profile, line)
            "Channel" -> run(Channel, line)
            "TextCases" -> run(TextCases, line)
            "Avatar" -> run(Avatar, line)
            "Reaction" -> run(Reaction, line)
            "Receipt" -> run(Receipt, line)
            "ReceiptPatch" -> run(ReceiptPatch, line)
            "ReceiptId" -> run(ReceiptId, line)
            "Journal" -> run(Journal, line)
            "StoredJournal" -> run(Journal) { Journal.restore(Json.parseToJsonElement(line)) }
            "Wallet" -> run(Wallet, line)
            "WalletPatch" -> run(WalletPatch, line)
            "WalletForm" -> run(Wallet) {
                check(formInput(line).isEmpty())
                val model = WalletForm().validated().getOrThrow()
                check(model == Wallet() && model.cutoff == Wallet.Defaults.cutoff)
                model
            }
            "Ledger" -> run(Ledger, line)
            "LedgerForm" -> run(Ledger) {
                val v = formInput(line)
                val model = LedgerForm(v.getValue("balance"), v.getValue("sequence"), v.getValue("code"),
                    v.getValue("fee"), v.getValue("ceiling"), v.getValue("at"), v.getValue("until")).validated().getOrThrow()
                check(LedgerForm(model).validated().getOrThrow().sameValueAs(model))
                model
            }
            "ExactValues" -> run(ExactValues, line)
            "ValueRange" -> run(ValueRange, line)
            "ProfilePatch" -> run(ProfilePatch, line)
            "Roster" -> run(Roster, line)
            "Visibility" -> run(Visibility, line)
            "Settings" -> run(Settings, line)
            "SettingsPatch" -> run(SettingsPatch, line)
            "WireCases" -> run(WireCases, line)
            "Event" -> run(Event, line)
            "MemberId" -> run(MemberId, line)
            "Member" -> run(Member, line)
            "Invitation" -> run(Invitation, line)
            "Venue" -> run(Venue, line)
            "Answer" -> run(Answer, line)
            "Schedule" -> schedule(line)
            "Session" -> run(Session, line)
            "Workshop" -> run(Workshop, line)
            "WorkshopPatch" -> run(WorkshopPatch, line)
            "ContactMethod" -> run(ContactMethod, line)
            "ContactList" -> run(ContactList, line)
            "Range" -> run(Range, line)
            "Formats" -> run(Formats, line)
            "Limits" -> run(Limits, line)
            "LimitsForm" -> run(Limits) {
                val values = formInput(line)
                val model = LimitsForm(values.getValue("low"), values.getValue("high"),
                    values.getValue("fee")).validated().getOrThrow()
                check(LimitsForm(model).validated().getOrThrow() == model)
                model
            }
            "Quote" -> run(Quote, line)
            "EventForm" -> run(Event) {
                val values = formInput(line)
                EventForm(values.getValue("title"), values.getValue("email"), values.getValue("capacity"),
                    values.getValue("startsOn"), values.getValue("endsOn")).validated().getOrThrow()
            }
            "QuoteForm" -> run(Quote) {
                val values = formInput(line)
                QuoteForm(values.getValue("amount"), values.getValue("ceiling"),
                    values.getValue("seats"), values.getValue("label")).validated().getOrThrow()
            }
            else -> error("Unknown model")
        })
    }
}
