import dev.mofustack.generated.Profile
import kotlinx.serialization.json.Json

fun main() {
    val profile = Json.decodeFromString(Profile, """{"name":"Mofu 🐾","bio":null}""")
    println(Json.encodeToString(Profile, profile))
}
