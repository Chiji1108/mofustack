import dev.mofustack.generated.Event
import dev.mofustack.generated.Profile
import dev.mofustack.schema.*

// Profile and Event come from separate runs of mofu generate. Both files belong to this module.
fun report(model: MofuValidatable<*>) = model.validate().map { it.path }

fun main() {
    val event = Event("", "host@example.org", 12, "2028-02-29", "2028-03-01")
    val profile = Profile(name = "", bio = null)
    val issues: List<MofuIssue> = profile.validate() + event.validate()
    check(issues.map { it.code } == listOf("text.minLength", "text.minLength"))
    check(issues.map { it.message(MofuLocale.JA) }.toSet().size == 1)
    check(report(profile) + report(event) == listOf(listOf(MofuPathPart.Key("name")), listOf(MofuPathPart.Key("title"))))
    println("Kotlin · two generated files share one issue type")
}
