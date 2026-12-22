mod db;
mod proto;
pub mod wire {
    include!(concat!(env!("OUT_DIR"), "/mofu.lab.rs"));
}

use prost::Message;
use receipt_models::{MofuPathPart, Receipt, ReceiptPatch};
use std::{fs, path::PathBuf};
use wire::{ReceiptChange, ReceiptRow, Transfer};

type LabResult<T> = Result<T, Box<dyn std::error::Error>>;

fn supported(data: &[u8]) -> LabResult<Transfer> {
    let message = Transfer::decode(data)?;
    if message.version != Some(1) {
        return Err("unrecognized transfer version; retain original bytes".into());
    }
    Ok(message)
}

fn sorted_ids(rows: &[Receipt]) -> std::collections::BTreeMap<&'static str, Vec<&str>> {
    type Compare = fn(&Receipt, &Receipt) -> std::cmp::Ordering;
    let order: &[(&str, Compare)] = &[
        ("id", Receipt::by_id),
        ("title", Receipt::by_title),
        ("seats", Receipt::by_seats),
        ("balance", Receipt::by_balance),
        ("sequence", Receipt::by_sequence),
        ("reference", Receipt::by_reference),
        ("price", Receipt::by_price),
        ("currency", Receipt::by_currency),
        ("ratio", Receipt::by_ratio),
        ("paid", Receipt::by_paid),
        ("day", Receipt::by_day),
        ("opens", Receipt::by_opens),
        ("createdAt", Receipt::by_created_at),
        ("ticket", Receipt::by_ticket),
        ("memo", Receipt::by_memo),
    ];
    order
        .iter()
        .map(|&(key, compare)| {
            let mut refs: Vec<_> = rows.iter().collect();
            refs.sort_by(|a, b| compare(a, b));
            (key, refs.into_iter().map(|r| r.id.as_str()).collect())
        })
        .collect()
}

fn main() -> LabResult<()> {
    let work = PathBuf::from(std::env::args_os().nth(1).unwrap());
    let file = |name: &str| fs::read(work.join(name));
    let from_kotlin = supported(&file("kotlin.pb")?)?;
    let rows = from_kotlin
        .rows
        .into_iter()
        .map(Receipt::try_from)
        .collect::<Result<Vec<_>, _>>()?;
    let patches = from_kotlin
        .patches
        .into_iter()
        .map(ReceiptPatch::try_from)
        .collect::<Result<Vec<_>, _>>()?;
    let restore = |name: &str| -> LabResult<Vec<Receipt>> {
        let raw: Vec<serde_json::Value> = serde_json::from_slice(&file(name)?)?;
        Ok(raw.iter().map(Receipt::restore).collect::<Result<_, _>>()?)
    };
    let expected = restore("input.json")?;
    let incomplete: Vec<serde_json::Value> = serde_json::from_slice(&file("incomplete.json")?)?;
    assert_eq!(Receipt::restore(&incomplete[0])?, expected[0]);
    let failure = Receipt::restore(&incomplete[1]).unwrap_err();
    assert_eq!(failure.issues.len(), 1);
    assert_eq!(failure.issues[0].code, "required");
    assert_eq!(
        failure.issues[0].path,
        [MofuPathPart::Key("currency".into())]
    );
    let changes: Vec<ReceiptPatch> = serde_json::from_slice(&file("patches.json")?)?;
    let expected_saves = restore("saves.json")?;
    assert_eq!(rows, expected);
    assert_eq!(patches, changes);
    let mut saves = vec![];
    let mut current = rows[0].clone();
    let incoming = supported(&file("kotlin-diffs.pb")?)?;
    assert_eq!(incoming.patches.len(), patches.len());
    let mut deltas = Transfer {
        version: Some(1),
        ..Default::default()
    };
    for (patch, wire) in patches.iter().zip(incoming.patches) {
        let next = patch.clone().apply_to(current.clone())?;
        let delta = ReceiptPatch::diff(&current, &next)?;
        let remote = ReceiptPatch::try_from(wire)?;
        assert_eq!(delta, remote);
        assert!(remote.apply_to(current)?.same_value(&next));
        deltas.patches.push(ReceiptChange::try_from(delta)?);
        current = next;
        saves.push(current.clone());
    }
    fs::write(work.join("rust-diffs.pb"), deltas.encode_to_vec())?;
    assert_eq!(saves, expected_saves);

    let bad = supported(&file("invalid.pb")?)?;
    let failures: Vec<(String, String)> =
        serde_json::from_str(include_str!("../../wire-failures.json"))?;
    assert_eq!(bad.rows.len(), failures.len());
    for (raw, (key, code)) in bad.rows.into_iter().zip(&failures) {
        let issues = Receipt::try_from(raw).unwrap_err().issues;
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].path, [MofuPathPart::Key(key.to_owned())]);
        assert_eq!(issues[0].code, code);
    }

    let future = file("future.pb")?;
    assert!(supported(&future).is_err());
    assert!(supported(&[]).is_err());
    assert!(supported(&[0x12, 0x06, 0xff]).is_err());
    // prost loses the added field. Never reconstruct a newer message from an older model.
    let decoded = Transfer::decode(future.as_slice())?;
    assert_eq!(decoded.version, Some(2));
    fs::write(work.join("unknown-lost.pb"), decoded.encode_to_vec())?;
    fs::write(work.join("opaque.pb"), future)?;

    let second = work.join("b.sqlite");
    let back = db::round_trip(&second, &rows, &saves)?;
    let readings: Vec<ReceiptPatch> = supported(&file("ratios-kotlin.pb")?)?
        .patches
        .into_iter()
        .map(ReceiptPatch::try_from)
        .collect::<Result<_, _>>()?;
    // Only the generated path dependency requests the precision feature from serde_json.
    let parsed: Vec<ReceiptPatch> = serde_json::from_slice(&file("ratios.json")?)?;
    assert_eq!(parsed.len(), readings.len());
    for (raw, via_jdbc) in parsed.iter().zip(&readings) {
        assert_eq!(
            raw.ratio.map(f64::to_bits),
            via_jdbc.ratio.map(f64::to_bits)
        );
    }
    let samples = Transfer {
        version: Some(1),
        rows: vec![],
        patches: db::ratio_samples(&second, readings)?
            .into_iter()
            .map(ReceiptChange::try_from)
            .collect::<Result<_, _>>()?,
    };
    fs::write(work.join("ratios-rust.pb"), samples.encode_to_vec())?;
    fs::write(
        work.join("rust-order.json"),
        serde_json::to_vec(&sorted_ids(&back))?,
    )?;
    let to_typescript = Transfer {
        version: Some(1),
        rows: back
            .into_iter()
            .map(ReceiptRow::try_from)
            .collect::<Result<_, _>>()?,
        patches: patches
            .into_iter()
            .map(ReceiptChange::try_from)
            .collect::<Result<_, _>>()?,
    };
    fs::write(work.join("rust.pb"), to_typescript.encode_to_vec())?;
    println!(
        "Rust · prost → SQLite {} → prost · {} rows · {} typed saves · {} rejected messages",
        rusqlite::version(),
        rows.len(),
        saves.len(),
        failures.len()
    );
    Ok(())
}
