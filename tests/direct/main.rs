use workshop_models::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::hint::black_box;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Count;
static ALLOCS: AtomicUsize = AtomicUsize::new(0);

#[global_allocator]
static GLOBAL: Count = Count;

// SAFETY: every allocation and deallocation is forwarded unchanged to the same system allocator.
// This single-threaded test counts calls without allocating from inside the hook.
unsafe impl GlobalAlloc for Count {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        ALLOCS.fetch_add(1, Ordering::Relaxed);
        unsafe { System.alloc(layout) }
    }

    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        unsafe { System.dealloc(p, layout) }
    }
}

fn main() -> Result<(), MofuValidationError> {
    let event = Event {
        title: "Print club".into(),
        email: "host@example.org".into(),
        capacity: 12,
        starts_on: "2028-02-29".into(),
        ends_on: "2028-03-01".into(),
    };
    event.validate()?;
    Event::TITLE.validate(&event.title)?;
    Event::TITLE.validate(event.title.as_str())?;
    assert_eq!(EventForm::CAPACITY.name(), "capacity");
    assert_eq!(
        Event::CAPACITY.validate(i64::MIN).unwrap_err().issues[0].code,
        "integer.unsafe"
    );
    assert_eq!(
        Event::EMAIL.validate("bad").unwrap_err().issues[0].message(MofuLocale::Ja),
        "メールアドレスを入力してください。"
    );
    let mut editor = EventForm::edit(event.clone());
    assert!(!editor.is_dirty() && editor.changed_fields()?.is_empty());
    editor.draft.capacity = "-".into();
    assert!(editor.is_dirty() && editor.changed_fields().is_err());
    assert_eq!(editor.commit().unwrap_err().issues[0].code, "type.integer");
    assert_eq!(editor.saved(), &event);
    assert_eq!(editor.draft.capacity, "-");
    editor.draft.capacity = "0012".into();
    assert!(editor.is_dirty() && editor.changed_fields()?.is_empty());
    editor.draft.capacity = "0032".into();
    assert!(
        editor
            .commit_with(|_| vec![Event::TITLE.issue("app.closed")])
            .is_err()
    );
    assert_eq!(editor.saved(), &event);
    assert_eq!(editor.draft.capacity, "0032");
    assert_eq!(editor.changed_fields()?, ["capacity"]);
    assert_eq!(editor.commit()?.capacity, 32);
    assert!(!editor.is_dirty() && editor.draft.capacity == "32");
    editor.draft.capacity = "-".into();
    editor.reset();
    assert_eq!(editor.draft.capacity, "32");
    editor.draft.title = "é".into();
    editor.commit()?;
    editor.draft.title = "e\u{301}".into();
    assert!(editor.is_dirty() && editor.changed_fields()? == ["title"]);

    let mut draft = EventForm::from(event.clone());
    draft.capacity = "-".into();
    draft.email = "bad".into();
    draft.ends_on = "2028-01-01".into();
    let errors = draft.validate().unwrap_err().issues;
    assert_eq!(
        errors.iter().map(|i| i.code).collect::<Vec<_>>(),
        ["format.email", "type.integer", "compare.gte"]
    );
    assert_eq!(
        EventForm::ENDS_ON.issues_in(&errors).next().unwrap().other,
        Some("startsOn")
    );
    assert!(
        draft
            .clone()
            .validated_with(|_| panic!("Must skip local checks"))
            .is_err()
    );
    for (raw, code) in [
        ("", "required"),
        ("-1", "integer.minimum"),
        ("0", "integer.minimum"),
        ("1 ", "type.integer"),
        ("1.0", "type.integer"),
        ("1e2", "type.integer"),
        ("201", "integer.maximum"),
        ("9999999999999999999999", "integer.unsafe"),
    ] {
        assert_eq!(
            EventForm::CAPACITY.validate(raw).unwrap_err().issues[0].code,
            code
        );
    }
    draft.capacity = "0012".into();
    draft.email.clone_from(&event.email);
    draft.ends_on.clone_from(&event.ends_on);
    let local = draft
        .clone()
        .validated_with(|event| {
            if event.capacity > 10 {
                vec![Event::CAPACITY.issue("app.room")]
            } else {
                vec![]
            }
        })
        .unwrap_err();
    assert_eq!(local.issues, [EventForm::CAPACITY.issue("app.room")]);
    assert_eq!(local.issues[0].path, [MofuPathPart::Key("capacity".into())]);
    let mut saved = draft.validated()?;
    assert_eq!(saved, event);
    saved.title.clear();
    assert_eq!(saved.validate(), Event::TITLE.validate(""));
    assert!(
        event
            .validate_with(|_| vec![MofuIssue::new("app.closed")])
            .is_err()
    );

    let raw = "10000000-0000-4000-b000-000000000001";
    assert!("bad".parse::<MemberId>().is_err());
    let member = Member {
        id: raw.parse()?,
        name: "Ada".into(),
        email: event.email.clone(),
    };
    Venue::Undecided.validate()?;
    let session = Session {
        starts_at: "09:00".into(),
        ends_at: "09:00:00".into(),
        speakers: vec![member.clone()],
        venue: Venue::Online(VenueOnline {
            link: "file:///tmp".into(),
        }),
    };
    let mut workshop = Workshop {
        title: event.title,
        email: event.email,
        capacity: event.capacity,
        starts_on: event.starts_on,
        ends_on: event.ends_on,
        id: raw.parse()?,
        host: member,
        sessions: vec![session],
        published_at: None,
        price: f64::NAN,
        notes: MofuField::Missing,
    };
    workshop.sessions[0].speakers[0].name.clear();
    let nested = workshop.validate().unwrap_err().issues;
    assert_eq!(
        nested.iter().map(|i| i.code).collect::<Vec<_>>(),
        ["text.minLength", "format.url", "compare.gt", "type.number"]
    );
    use MofuPathPart::{Index, Key};
    assert_eq!(
        nested[0].path,
        [
            Key("sessions".into()),
            Index(0),
            Key("speakers".into()),
            Index(0),
            Key("name".into())
        ]
    );
    assert_eq!(Workshop::SESSIONS.issues_in(&nested).count(), 3);
    workshop.sessions[0].speakers[0] = workshop.host.clone();
    workshop.sessions[0].venue = Venue::Studio(VenueStudio {
        room: "A".into(),
        floor: None,
    });
    workshop.sessions[0].ends_at = "09:01".into();
    workshop.price = 49.99;
    workshop.published_at = Some("2028-03-02T10:05:00.001Z".into());
    workshop.notes = MofuField::Value(Some("Bring paper".into()));
    Workshop::SESSIONS.validate(&workshop.sessions)?;
    Workshop::SESSIONS.validate(workshop.sessions.as_slice())?;
    let checked = workshop.validated_with(|_| vec![])?;
    let before = ALLOCS.load(Ordering::Relaxed);
    for _ in 0..1000 {
        black_box(&checked).validate()?;
    }
    assert_eq!(ALLOCS.load(Ordering::Relaxed) - before, 0);
    let repriced = WorkshopPatch {
        price: Some(25.0),
        ..Default::default()
    }
    .apply_to(checked.clone())?;
    assert_eq!(repriced.price, 25.0);
    assert_eq!(repriced.notes, MofuField::Value(Some("Bring paper".into())));
    let cleared = WorkshopPatch {
        notes: MofuField::Value(None),
        published_at: MofuField::Value(None),
        ..Default::default()
    }
    .apply_to(repriced)?;
    assert_eq!(cleared.notes, MofuField::Value(None));
    assert!(cleared.published_at.is_none());
    let delta = WorkshopPatch::diff(&checked, &cleared)?;
    assert_eq!(delta.price, Some(25.0));
    assert_eq!(delta.published_at, MofuField::Value(None));
    assert_eq!(delta.notes, MofuField::Value(None));
    assert_eq!(delta.apply_to(checked.clone())?, cleared);
    let mut unsupported = cleared.clone();
    unsupported.host.name = "Other".into();
    unsupported.notes = MofuField::Missing;
    let issues = WorkshopPatch::diff(&checked, &unsupported)
        .unwrap_err()
        .issues;
    assert_eq!(issues.len(), 2);
    assert_eq!(issues[0], Workshop::HOST.issue("patch.excluded"));
    assert_eq!(issues[1], Workshop::NOTES.issue("patch.unset"));
    let mut patch = WorkshopPatch {
        notes: MofuField::Value(None),
        ..Default::default()
    };
    patch.validate()?;
    assert_eq!(WorkshopPatch::default().notes, MofuField::Missing);
    let mixed = WorkshopPatch {
        capacity: Some(0),
        starts_on: Some("2030-02-01".into()),
        ..Default::default()
    }
    .apply_to(cleared.clone())
    .unwrap_err();
    assert_eq!(
        mixed.issues.iter().map(|i| i.code).collect::<Vec<_>>(),
        ["integer.minimum", "compare.gte"]
    );
    patch.starts_on = Some("2029-12-01".into());
    patch.validate()?;
    assert_eq!(
        patch.clone().apply_to(cleared).unwrap_err().issues[0].code,
        "compare.gte"
    );
    patch.ends_on = Some("2001-01-01".into());
    assert_eq!(patch.validate().unwrap_err().issues[0].code, "compare.gte");
    println!("Rust direct validation passed (0 allocations in 1,000 valid nested saves)");
    Ok(())
}
