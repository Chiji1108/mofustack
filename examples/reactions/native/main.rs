use reaction_models::{Avatar, Channel, MofuText, MofuValidationError, Reaction, ReactionForm};

fn main() -> Result<(), MofuValidationError> {
    let topic = MofuText::normalize("　Print-Club ", &[MofuText::Trim, MofuText::AsciiLower]);
    Channel::TOPIC.validate(&topic)?;
    let imported = Avatar { icon: "❤".into() }.validated()?;
    let start = Reaction {
        icon: "🐾".into(),
        count: 1,
    }
    .validated()?;
    let mut editor = ReactionForm::edit(start);
    for icon in std::env::args().skip(1) {
        editor.draft.icon = icon;
        match editor.commit() {
            Ok(reaction) => println!("{}", reaction.icon),
            Err(error) => println!("{}", error.issues[0].code),
        }
    }
    println!("{topic} {} {}", imported.icon, editor.saved().icon);
    Ok(())
}
