//! Event and Receipt come from separate runs of mofu generate. One function reads the issues of both crates.
use receipt_models::Receipt;
use workshop_models::{Event, MofuIssue, MofuValidationError};

fn first(error: &MofuValidationError) -> &MofuIssue {
    &error.issues[0]
}

fn main() {
    let event = Event {
        title: String::new(),
        email: "host@example.org".into(),
        capacity: 12,
        starts_on: "2028-02-29".into(),
        ends_on: "2028-03-01".into(),
    };
    let event = event.validate().unwrap_err();
    let seats = Receipt::SEATS.validate(-1).unwrap_err();
    assert_eq!(first(&event).code, "text.minLength");
    assert_eq!(first(&seats).code, "integer.minimum");
    println!("Rust · two generated crates share one issue type");
}
