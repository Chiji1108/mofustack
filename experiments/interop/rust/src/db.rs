use crate::{LabResult, proto};
use receipt_models::*;
use rusqlite::{Connection, OpenFlags, Row, Statement, named_params};
use std::path::Path;

const DDL: &str = include_str!("../../generated/schema.sql");
const INSERT: &str = include_str!("../../generated/insert.sql");

fn save(s: &mut Statement<'_>, row: &Receipt) -> LabResult<()> {
    row.validate()?;
    let memo = row.memo.supplied().and_then(|m| m.as_deref());
    let count = s.execute(named_params! {
        ":id": row.id.as_str(),
        ":title": row.title,
        ":seats": row.seats,
        ":balance": row.balance,
        ":sequence": row.sequence.to_be_bytes().as_slice(),
        ":reference": row.reference.as_str(),
        ":price": row.price.to_string(),
        ":currency": proto::label(row.currency),
        ":ratio": row.ratio,
        ":paid": row.paid,
        ":day": row.day,
        ":opens": row.opens,
        ":created_at": row.created_at.to_string(),
        ":ticket": row.ticket,
        ":memo": memo,
        ":memo_present": !row.memo.is_missing(),
    })?;
    assert_eq!(count, 1);
    Ok(())
}

fn read(r: &Row<'_>) -> LabResult<Receipt> {
    let text = |name: &str| r.get::<_, String>(name);
    let seq = r.get::<_, Vec<u8>>("sequence")?;
    let sequence = u64::from_be_bytes(seq.as_slice().try_into()?);
    let memo = match (
        r.get::<_, i64>("memo_present")?,
        r.get::<_, Option<String>>("memo")?,
    ) {
        (0, None) => MofuField::Missing,
        (1, v) => MofuField::Value(v),
        _ => return Err("invalid memo presence".into()),
    };
    let row = Receipt {
        id: text("id")?.parse()?,
        title: text("title")?,
        seats: r.get("seats")?,
        balance: r.get("balance")?,
        sequence,
        reference: text("reference")?.parse()?,
        price: text("price")?.parse()?,
        currency: proto::currency(&text("currency")?)?,
        ratio: r.get("ratio")?,
        paid: match r.get::<_, i64>("paid")? {
            0 => false,
            1 => true,
            _ => return Err("invalid paid flag".into()),
        },
        day: text("day")?,
        opens: text("opens")?,
        created_at: text("created_at")?.parse()?,
        ticket: r.get("ticket")?,
        memo,
    }
    .validated()?;
    if row.price.to_string() != text("price")?
        || row.created_at.to_string() != text("created_at")?
        || row.id.as_str() != text("id")?
    {
        return Err("noncanonical storage".into());
    }
    Ok(row)
}

pub fn ratio_samples(path: &Path, edits: Vec<ReceiptPatch>) -> LabResult<Vec<ReceiptPatch>> {
    let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    let tx = db.transaction()?;
    tx.execute_batch(include_str!("../../ratios.sql"))?;
    {
        let mut statement = tx.prepare("INSERT INTO ratio_samples (ratio) VALUES (?)")?;
        for edit in &edits {
            edit.validate()?;
            statement.execute([edit.ratio.ok_or("Expected a ratio edit")?])?;
        }
    }
    tx.commit()?;
    drop(db);
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut query = db.prepare("SELECT ratio FROM ratio_samples ORDER BY rowid")?;
    let mut cursor = query.query([])?;
    let mut back = Vec::with_capacity(edits.len());
    while let Some(row) = cursor.next()? {
        let ratio: f64 = row.get(0)?;
        assert_eq!(
            Some(ratio.to_bits()),
            edits[back.len()].ratio.map(f64::to_bits)
        );
        back.push(ReceiptPatch {
            ratio: Some(ratio),
            ..Default::default()
        });
    }
    assert_eq!(edits, back);
    Ok(back)
}

pub fn round_trip(path: &Path, rows: &[Receipt], saves: &[Receipt]) -> LabResult<Vec<Receipt>> {
    {
        let mut db = Connection::open(path)?;
        let tx = db.transaction()?;
        tx.execute_batch(DDL)?;
        tx.execute_batch(&DDL.replace("TABLE receipts", "TABLE applied"))?;
        {
            let mut insert = tx.prepare(INSERT)?;
            for row in rows {
                save(&mut insert, row)?;
            }
            // One separate snapshot per edit. No application data or sync behavior lives here.
            let mut replace = tx.prepare(
                &INSERT.replace("INSERT INTO receipts", "INSERT OR REPLACE INTO applied"),
            )?;
            let mut select = tx.prepare("SELECT * FROM applied")?;
            for expected in saves {
                save(&mut replace, expected)?;
                let mut cursor = select.query([])?;
                assert_eq!(&read(cursor.next()?.unwrap())?, expected);
                assert!(cursor.next()?.is_none());
            }
        }
        tx.commit()?;
    }
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut select = db.prepare("SELECT * FROM receipts ORDER BY rowid")?;
    let mut cursor = select.query([])?;
    let mut restored = vec![];
    while let Some(row) = cursor.next()? {
        restored.push(read(row)?);
    }
    assert_eq!(rows, restored);
    for (a, b) in rows.iter().zip(&restored) {
        assert_eq!(a.ratio.to_bits(), b.ratio.to_bits());
    }
    Ok(restored)
}
