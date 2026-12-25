#[path = "../../../../../.build/conformance/generated/models.rs"]
pub mod models;
use models::*;
use serde_json::{Value, json};
use std::io::{self, BufRead};

macro_rules! run {
    ($model:ty, $input:expr) => {{
        let raw: Value = serde_json::from_str($input).unwrap();
        let typed = serde_json::from_str::<$model>($input);
        match <$model>::parse(&raw) {
            Ok(value) => {
                assert_eq!(value, typed.unwrap());
                let encoded = serde_json::to_string(&value).unwrap();
                assert_eq!(value, serde_json::from_str(&encoded).unwrap());
                json!({ "value": value })
            }
            Err(error) => {
                assert!(typed.is_err());
                json!(error)
            }
        }
    }};
}

fn form<T: serde::Serialize>(result: Result<T, MofuValidationError>) -> Value {
    match result {
        Ok(value) => json!({ "value": value }),
        Err(error) => json!(error),
    }
}

fn typed_checks() {
    let raw = "\u{85} Aßİé🐾 \u{3000}";
    assert_eq!(
        MofuText::normalize(raw, &[MofuText::Trim, MofuText::AsciiLower]),
        "aßİé🐾"
    );
    assert_eq!(MofuText::normalize("bß", &[MofuText::AsciiUpper]), "Bß");
    let a = TextCases {
        slot: Some("09:00".parse().unwrap()),
        tags: Some(vec!["é".parse().unwrap()]),
        ..Default::default()
    };
    let b = TextCases {
        slot: Some("09:00:00".parse().unwrap()),
        tags: Some(vec!["e\u{301}".parse().unwrap()]),
        ..Default::default()
    };
    assert_eq!(a.changed_fields(&b), ["tags"]);
    let error = TextCases::SOCK.validate(Some("no".to_owned())).unwrap_err();
    assert_eq!(
        error.issues[0].message(MofuLocale::Ja),
        "「🐾」で始めてください。"
    );
    let error = ExactValues::BOUNDED.validate(Some(i64::MAX)).unwrap_err();
    assert_eq!(
        error.issues[0].message(MofuLocale::Ja),
        "9007199254740993以下で入力してください。"
    );
    for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let patch = ReceiptPatch {
            ratio: Some(value),
            ..Default::default()
        };
        assert!(
            serde_json::to_string(&patch)
                .unwrap_err()
                .to_string()
                .contains("type.number")
        );
    }
}

fn conversions(line: &str) -> Value {
    let [kind, raw]: [String; 2] = serde_json::from_str(line).unwrap();
    if kind == "instant" {
        let time: MofuInstant = raw.parse().unwrap();
        let floor = time.floor_epoch_milliseconds();
        let restored = MofuInstant::from_epoch_milliseconds(floor).unwrap();
        return json!([
            time.exact_epoch_milliseconds()
                .map(|n| n.to_string())
                .unwrap_or_else(|| "-".into()),
            floor.to_string(),
            restored.to_string(),
        ]);
    }
    fn check<const P: usize, const S: usize>(raw: &str) -> [String; 3] {
        use MofuRounding::*;
        [HalfEven, HalfAway, Truncate].map(|mode| {
            MofuDecimal::<P, S>::rounded(raw, mode).map_or_else(
                |error| error.issues[0].code.into(),
                |value| value.to_string(),
            )
        })
    }
    json!(
        [
            check::<24, 2>(&raw),
            check::<5, 2>(&raw),
            check::<2, 2>(&raw),
            check::<3, 0>(&raw),
        ]
        .concat()
    )
}

fn main() {
    let model = std::env::args().nth(1).unwrap();
    if model == "TextCases" {
        typed_checks();
    }
    for line in io::stdin().lock().lines() {
        let line = line.unwrap();
        let result = match model.as_str() {
            "Conversions" => conversions(&line),
            "Profile" => run!(Profile, &line),
            "Channel" => run!(Channel, &line),
            "TextCases" => run!(TextCases, &line),
            "Avatar" => run!(Avatar, &line),
            "Reaction" => run!(Reaction, &line),
            "Receipt" => run!(Receipt, &line),
            "ReceiptPatch" => run!(ReceiptPatch, &line),
            "ReceiptId" => run!(ReceiptId, &line),
            "Journal" => run!(Journal, &line),
            "StoredJournal" => form(Journal::restore(&serde_json::from_str(&line).unwrap())),
            "Wallet" => run!(Wallet, &line),
            "WalletPatch" => run!(WalletPatch, &line),
            "WalletForm" => {
                assert_eq!(line, "{}");
                let wallet = Wallet::default();
                assert_eq!(wallet.cutoff, Wallet::default_cutoff());
                let result = WalletForm::from(wallet.clone()).validated();
                assert_eq!(result.as_ref().unwrap(), &wallet);
                form(result)
            }
            "Ledger" => run!(Ledger, &line),
            "LedgerForm" => {
                let v: std::collections::HashMap<String, String> =
                    serde_json::from_str(&line).unwrap();
                let result = LedgerForm {
                    balance: v["balance"].clone(),
                    sequence: v["sequence"].clone(),
                    code: v["code"].clone(),
                    fee: v["fee"].clone(),
                    ceiling: v["ceiling"].clone(),
                    at: v["at"].clone(),
                    until: v["until"].clone(),
                }
                .validated();
                if let Ok(model) = &result {
                    let saved = LedgerForm::from(model.clone()).validated().unwrap();
                    assert!(model.same_value(&saved));
                }
                form(result)
            }
            "ExactValues" => run!(ExactValues, &line),
            "ValueRange" => run!(ValueRange, &line),
            "ProfilePatch" => run!(ProfilePatch, &line),
            "Roster" => run!(Roster, &line),
            "Visibility" => run!(Visibility, &line),
            "Settings" => run!(Settings, &line),
            "SettingsPatch" => run!(SettingsPatch, &line),
            "WireCases" => run!(WireCases, &line),
            "Event" => run!(Event, &line),
            "Schedule" => {
                let raw: Value = serde_json::from_str(&line).unwrap();
                let date = |v: &Value, key: &str| v[key].as_str().unwrap().to_owned();
                let values = Schedule {
                    starts_on: date(&raw, "startsOn"),
                    ends_on: date(&raw, "endsOn"),
                    periods: raw["periods"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|period| SchedulePeriodsItem {
                            starts_on: date(period, "startsOn"),
                            ends_on: date(period, "endsOn"),
                        })
                        .collect(),
                };
                let direct = form(values.validated());
                assert_eq!(direct, run!(Schedule, &line));
                direct
            }
            "MemberId" => run!(MemberId, &line),
            "Member" => run!(Member, &line),
            "Invitation" => run!(Invitation, &line),
            "Venue" => run!(Venue, &line),
            "Answer" => run!(Answer, &line),
            "Session" => run!(Session, &line),
            "Workshop" => run!(Workshop, &line),
            "WorkshopPatch" => run!(WorkshopPatch, &line),
            "ContactMethod" => run!(ContactMethod, &line),
            "ContactList" => run!(ContactList, &line),
            "Range" => run!(Range, &line),
            "Formats" => run!(Formats, &line),
            "Limits" => run!(Limits, &line),
            "LimitsForm" => {
                let values: std::collections::HashMap<String, String> =
                    serde_json::from_str(&line).unwrap();
                let draft = LimitsForm {
                    low: values["low"].clone(),
                    high: values["high"].clone(),
                    fee: values["fee"].clone(),
                };
                let result = draft.validated();
                if let Ok(ref model) = result {
                    assert_eq!(&LimitsForm::from(model.clone()).validated().unwrap(), model);
                }
                form(result)
            }
            "Quote" => run!(Quote, &line),
            "EventForm" => {
                let values: std::collections::HashMap<String, String> =
                    serde_json::from_str(&line).unwrap();
                form(
                    EventForm {
                        title: values["title"].clone(),
                        email: values["email"].clone(),
                        capacity: values["capacity"].clone(),
                        starts_on: values["startsOn"].clone(),
                        ends_on: values["endsOn"].clone(),
                    }
                    .validated(),
                )
            }
            "QuoteForm" => {
                let values: std::collections::HashMap<String, String> =
                    serde_json::from_str(&line).unwrap();
                form(
                    QuoteForm {
                        amount: values["amount"].clone(),
                        ceiling: values["ceiling"].clone(),
                        seats: values["seats"].clone(),
                        label: values["label"].clone(),
                    }
                    .validated(),
                )
            }
            _ => panic!("Unknown model"),
        };
        println!("{result}");
    }
}
