#[path = "../../examples/workshop/generated/models.rs"]
pub mod models;

use models::{Event, EventForm, MofuValidationError};
use std::{hint::black_box, time::Instant};

fn measure(issues_per_pair: usize, run: impl Fn(usize) -> Result<(), MofuValidationError>) -> u128 {
    let n = 20_000;
    let mut samples = Vec::new();
    for batch in 0..11 {
        let mut count = 0;
        let start = Instant::now();
        for i in 0..n {
            if let Err(error) = black_box(run(black_box(i & 1))) {
                count += error.issues.len();
            }
        }
        let elapsed = start.elapsed().as_nanos();
        assert_eq!(count, n / 2 * issues_per_pair);
        if batch >= 4 {
            samples.push(elapsed / (n as u128));
        }
    }
    samples.sort_unstable();
    samples[3]
}

fn main() {
    let good = Event {
        title: "Workshop".into(),
        email: "host@example.org".into(),
        capacity: 12,
        starts_on: "2028-02-29".into(),
        ends_on: "2028-03-01".into(),
    };
    let bad = Event {
        capacity: 0,
        email: "x".into(),
        ends_on: "2028-02-01".into(),
        ..good.clone()
    };
    let events = [good, bad];
    let edits = ["0012", "-"];
    let drafts = events
        .clone()
        .map(EventForm::from)
        .into_iter()
        .zip(edits)
        .map(|(mut draft, text)| {
            draft.capacity = text.into();
            draft
        })
        .collect::<Vec<_>>();

    println!("{}", measure(1, |i| EventForm::CAPACITY.validate(edits[i])));
    println!("{}", measure(3, |i| events[i].validate()));
    println!("{}", measure(3, |i| drafts[i].validate()));
}
