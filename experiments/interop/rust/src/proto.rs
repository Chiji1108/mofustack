use crate::wire::{ReceiptChange, ReceiptRow, receipt_change, receipt_row};
use prost_types::Timestamp;
use receipt_models::*;
use std::str::FromStr;

fn error(key: &str, code: &'static str) -> MofuValidationError {
    MofuValidationError {
        issues: vec![MofuIssue::new(code).at(key)],
    }
}

fn required<T>(key: &str, field: Option<T>) -> Result<T, MofuValidationError> {
    field.ok_or_else(|| error(key, "required"))
}

pub fn currency(value: &str) -> Result<ReceiptCurrency, MofuValidationError> {
    use ReceiptCurrency::*;
    match value {
        "usd" => Ok(Usd),
        "eur" => Ok(Eur),
        "jpy" => Ok(Jpy),
        _ => Err(error("currency", "enum.value")),
    }
}

pub fn label(value: ReceiptCurrency) -> &'static str {
    use ReceiptCurrency::*;
    match value {
        Usd => "usd",
        Eur => "eur",
        Jpy => "jpy",
    }
}

fn checked<T: FromStr<Err = MofuValidationError>>(
    name: &str,
    s: String,
) -> Result<T, MofuValidationError> {
    s.parse::<T>().map_err(|e| MofuValidationError {
        issues: e.issues.into_iter().map(|issue| issue.at(name)).collect(),
    })
}

fn instant(value: Timestamp) -> Result<MofuInstant, MofuValidationError> {
    // prost_types::Timestamp::normalize() would change malformed inputs. Reject them at the edge.
    let bad = || error("createdAt", "instant.range");
    let nanos = u32::try_from(value.nanos).map_err(|_| bad())?;
    MofuInstant::new(value.seconds, nanos).map_err(|_| bad())
}

fn timestamp(value: MofuInstant) -> Timestamp {
    Timestamp {
        seconds: value.seconds(),
        nanos: value.nanoseconds() as i32,
    }
}

// Convert through typed fields in both directions. No serde or JSON data participates in this path.
impl TryFrom<ReceiptRow> for Receipt {
    type Error = MofuValidationError;

    fn try_from(r: ReceiptRow) -> Result<Self, Self::Error> {
        use receipt_row::MemoState::*;
        Self {
            id: checked("id", required("id", r.id)?)?,
            title: required("title", r.title)?,
            seats: required("seats", r.seats)?,
            balance: required("balance", r.balance)?,
            sequence: required("sequence", r.sequence)?,
            reference: checked("reference", required("reference", r.reference)?)?,
            price: checked("price", required("price", r.price)?)?,
            currency: currency(&required("currency", r.currency)?)?,
            ratio: required("ratio", r.ratio)?,
            paid: required("paid", r.paid)?,
            day: required("day", r.day)?,
            opens: required("opens", r.opens)?,
            created_at: instant(required("createdAt", r.created_at)?)?,
            ticket: required("ticket", r.ticket)?,
            memo: match r.memo_state {
                None => MofuField::Missing,
                Some(Memo(s)) => MofuField::Value(Some(s)),
                Some(MemoNull(0)) => MofuField::Value(None),
                Some(MemoNull(_)) => return Err(error("memo", "enum.value")),
            },
        }
        .validated()
    }
}

impl TryFrom<Receipt> for ReceiptRow {
    type Error = MofuValidationError;

    fn try_from(r: Receipt) -> Result<Self, Self::Error> {
        use receipt_row::MemoState::*;
        r.validate()?;
        Ok(Self {
            id: Some(r.id.to_string()),
            title: Some(r.title),
            seats: Some(r.seats),
            balance: Some(r.balance),
            sequence: Some(r.sequence),
            reference: Some(r.reference.to_string()),
            price: Some(r.price.to_string()),
            currency: Some(label(r.currency).to_owned()),
            ratio: Some(r.ratio),
            paid: Some(r.paid),
            day: Some(r.day),
            opens: Some(r.opens),
            created_at: Some(timestamp(r.created_at)),
            ticket: Some(r.ticket),
            memo_state: match r.memo {
                MofuField::Missing => None,
                MofuField::Value(Some(s)) => Some(Memo(s)),
                MofuField::Value(None) => Some(MemoNull(0)),
            },
        })
    }
}

impl TryFrom<ReceiptChange> for ReceiptPatch {
    type Error = MofuValidationError;

    fn try_from(p: ReceiptChange) -> Result<Self, Self::Error> {
        use receipt_change::MemoState::*;
        Self {
            title: p.title,
            seats: p.seats,
            balance: p.balance,
            sequence: p.sequence,
            reference: p.reference.map(|v| checked("reference", v)).transpose()?,
            price: p.price.map(|v| checked("price", v)).transpose()?,
            currency: p.currency.as_deref().map(currency).transpose()?,
            ratio: p.ratio,
            paid: p.paid,
            day: p.day,
            opens: p.opens,
            created_at: p.created_at.map(instant).transpose()?,
            ticket: p.ticket,
            memo: match p.memo_state {
                None => MofuField::Missing,
                Some(Memo(s)) => MofuField::Value(Some(s)),
                Some(MemoNull(0)) => MofuField::Value(None),
                Some(MemoNull(_)) => return Err(error("memo", "enum.value")),
            },
        }
        .validated()
    }
}

impl TryFrom<ReceiptPatch> for ReceiptChange {
    type Error = MofuValidationError;

    fn try_from(p: ReceiptPatch) -> Result<Self, Self::Error> {
        use receipt_change::MemoState::*;
        p.validate()?;
        Ok(Self {
            title: p.title,
            seats: p.seats,
            balance: p.balance,
            sequence: p.sequence,
            reference: p.reference.map(|n| n.to_string()),
            price: p.price.map(|n| n.to_string()),
            currency: p.currency.map(|c| label(c).to_owned()),
            ratio: p.ratio,
            paid: p.paid,
            day: p.day,
            opens: p.opens,
            created_at: p.created_at.map(timestamp),
            ticket: p.ticket,
            memo_state: match p.memo {
                MofuField::Missing => None,
                MofuField::Value(Some(s)) => Some(Memo(s)),
                MofuField::Value(None) => Some(MemoNull(0)),
            },
        })
    }
}
