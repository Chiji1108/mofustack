import MofuSchema

let topic = MofuText.normalize("　Print-Club ", .trim, .asciiLower)
precondition(Channel.Fields.topic.validate(topic).isEmpty)
let imported = try Avatar(icon: "❤").validated()
let start = try Reaction(icon: "🐾").validated()
var editor = ReactionForm.edit(start)
for icon in CommandLine.arguments.dropFirst() {
    editor.draft.icon = icon
    do {
        let reaction = try editor.commit()
        print(reaction.icon)
    } catch {
        print(error.issues[0].code)
    }
}
print(topic, imported.icon, editor.saved.icon)
