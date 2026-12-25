use crate::big::compare_digits;
use crate::{MofuInstant, MofuIssue};
use std::cmp::Ordering;

/// What equality, ordering and comparisons see of a value.
#[derive(Debug, Clone, Copy)]
pub enum Key<'a> {
    /// No such key, or a value that already broke a rule.
    Missing,
    Null,
    Integer(i128),
    Number(f64),
    /// Canonical base-10 digits. Decimals use their coefficients.
    Digits(&'a str),
    Instant(MofuInstant),
    /// Data, and text in the order of its code points.
    Bytes(&'a [u8]),
    /// Text that ignores ASCII case.
    Folded(&'a str),
    /// Text with an optional ending, already filled in.
    Parts(&'a str, &'a str),
    /// Lists and models have no order.
    Opaque,
}

impl Key<'_> {
    fn rank(self) -> u8 {
        match self {
            Self::Missing => 0,
            Self::Null => 1,
            _ => 2,
        }
    }

    pub(crate) fn same(self, other: Self) -> bool {
        match (self, other) {
            (Self::Number(a), Self::Number(b)) => a == b,
            _ => self.compare(other).is_eq(),
        }
    }

    pub(crate) fn compare(self, other: Self) -> Ordering {
        match (self, other) {
            (Self::Integer(a), Self::Integer(b)) => a.cmp(&b),
            (Self::Number(a), Self::Number(b)) if a == b => Ordering::Equal,
            (Self::Number(a), Self::Number(b)) => a.total_cmp(&b),
            (Self::Digits(a), Self::Digits(b)) => compare_digits(a, b),
            (Self::Instant(a), Self::Instant(b)) => a.cmp(&b),
            (Self::Bytes(a), Self::Bytes(b)) => a.cmp(b),
            (Self::Folded(a), Self::Folded(b)) => {
                let lower = |b: u8| b.to_ascii_lowercase();
                a.bytes().map(lower).cmp(b.bytes().map(lower))
            }
            (Self::Parts(a, x), Self::Parts(b, y)) => (a, x).cmp(&(b, y)),
            _ => self.rank().cmp(&other.rank()),
        }
    }
}

/// A field in a comparison such as `endsOn >= startsOn`.
#[derive(Debug, Clone, Copy)]
pub struct Operand<'a> {
    pub(crate) name: &'static str,
    pub(crate) key: Key<'a>,
}

/// A comparison operator from the schema.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    Lt,
    Lte,
    Gt,
    Gte,
    Eq,
    Ne,
}

impl Op {
    fn holds(self, order: Ordering) -> bool {
        match self {
            Self::Lt => order.is_lt(),
            Self::Lte => order.is_le(),
            Self::Gt => order.is_gt(),
            Self::Gte => order.is_ge(),
            Self::Eq => order.is_eq(),
            Self::Ne => order.is_ne(),
        }
    }

    fn code(self) -> &'static str {
        match self {
            Self::Lt => "compare.lt",
            Self::Lte => "compare.lte",
            Self::Gt => "compare.gt",
            Self::Gte => "compare.gte",
            Self::Eq => "compare.eq",
            Self::Ne => "compare.ne",
        }
    }

    /// The issue for a broken comparison. A field without a value is never compared.
    pub(crate) fn violation(self, left: Operand<'_>, right: Operand<'_>) -> Option<MofuIssue> {
        let present = left.key.rank() == 2 && right.key.rank() == 2;
        (present && !self.holds(left.key.compare(right.key))).then(|| {
            MofuIssue::new(self.code())
                .at(left.name)
                .compared_to(right.name)
        })
    }
}
