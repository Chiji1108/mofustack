import dev.mofustack.reactions.*
import dev.mofustack.schema.*

fun main(args: Array<String>) {
    val topic = MofuText.normalize("　Print-Club ", MofuText.TRIM, MofuText.ASCII_LOWER)
    check(Channel.Fields.topic.validate(topic).isEmpty())
    val imported = Avatar(icon = "❤").validated().getOrThrow()
    val start = Reaction(icon = "🐾").validated().getOrThrow()
    var editor = ReactionForm.edit(start)
    for (icon in args) {
        editor = editor.withDraft(editor.draft.copy(icon = icon))
        editor.commit()
            .onSuccess {
                editor = it
                println(it.saved.icon)
            }
            .onFailure {
                println(editor.issues.first().code)
            }
    }
    println("${topic} ${imported.icon} ${editor.saved.icon}")
}
