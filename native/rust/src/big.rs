use crate::{MofuIssue, MofuValidationError};
use std::cmp::Ordering;

/// An integer of any size, stored as the digits that JSON carries.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct MofuBigInteger(pub(crate) String);

impl MofuBigInteger {
    /// The canonical base-10 digits, with a leading `-` for negative numbers.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// An optional minus sign and digits without leading zeros.
pub(crate) fn is_canonical(text: &str) -> bool {
    let digits = text.strip_prefix('-').unwrap_or(text);
    text == "0"
        || (!digits.is_empty()
            && !digits.starts_with('0')
            && digits.bytes().all(|b| b.is_ascii_digit()))
}

/// Compare canonical digits by their numeric value.
pub(crate) fn compare_digits(a: &str, b: &str) -> Ordering {
    match (a.starts_with('-'), b.starts_with('-')) {
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        (true, true) => b.len().cmp(&a.len()).then_with(|| b.cmp(a)),
        (false, false) => a.len().cmp(&b.len()).then_with(|| a.cmp(b)),
    }
}

impl Ord for MofuBigInteger {
    fn cmp(&self, other: &Self) -> Ordering {
        compare_digits(&self.0, &other.0)
    }
}

impl PartialOrd for MofuBigInteger {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl std::str::FromStr for MofuBigInteger {
    type Err = MofuValidationError;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        if is_canonical(text) {
            Ok(Self(text.to_owned()))
        } else {
            Err(MofuIssue::new("integer.syntax").into())
        }
    }
}

impl std::fmt::Display for MofuBigInteger {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        out.write_str(&self.0)
    }
}
