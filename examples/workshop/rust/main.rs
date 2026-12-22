#[path = "../generated/models.rs"]
pub mod models;

use models::{Event, EventForm, MofuLocale};
use std::{env, process::ExitCode};

fn main() -> ExitCode {
    let saved = Event {
        title: "Woodblock Printing".into(),
        email: "studio@example.org".into(),
        capacity: 12,
        starts_on: "2028-03-12".into(),
        ends_on: "2028-03-14".into(),
    };
    let mut editor = EventForm::edit(saved);
    let mut locale = MofuLocale::En;

    // Each argument is an edit. Keep failed input until the next edit.
    for text in env::args().skip(1) {
        if text == "--ja" {
            locale = MofuLocale::Ja;
            continue;
        }
        editor.draft.capacity = text;
        if let Err(error) = EventForm::CAPACITY.validate(&editor.draft.capacity) {
            for issue in error.issues {
                eprintln!(
                    "{} [{}] {}",
                    Event::CAPACITY.name,
                    issue.code,
                    issue.message(locale)
                );
            }
        }
    }

    // The final check includes the date relationship and every other field.
    match editor.commit() {
        Ok(event) => {
            println!("{} · {} · {}", event.title, event.starts_on, event.capacity);
            ExitCode::SUCCESS
        }
        Err(_) => ExitCode::FAILURE,
    }
}
