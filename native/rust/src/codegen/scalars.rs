use super::format::Format;
#[cfg(feature = "json")]
use super::json::{Input, Style, read_base64};
use super::key::Key;
#[cfg(feature = "json")]
use super::rule::accept;
use super::rule::{List, Nullable, Optional, Presence, Rule};
#[cfg(feature = "json")]
use crate::big::is_canonical;
use crate::{MofuBigInteger, MofuDecimal, MofuInstant, MofuIssue, MofuText};
use std::cmp::Ordering;

/// Every rule can be made optional or nullable, or become the items of a list.
macro_rules! combine {
    ($([$($generics:tt)*] $rule:ty),* $(,)?) => { $(
        impl<$($generics)*> $rule {
            pub const fn optional(self) -> Optional<Self> {
                Optional(self)
            }

            pub const fn nullable(self) -> Nullable<Self> {
                Nullable(self)
            }

            pub const fn list(self) -> List<Self> {
                List {
                    items: self,
                    min: None,
                    max: None,
                }
            }
        }
    )* };
}

combine!(
    [] Text,
    [] Integer,
    [] Number,
    [] Boolean,
    [] Wide<i64>,
    [] Wide<u64>,
    [] BigInteger,
    [const P: usize, const S: usize] Decimal<P, S>,
    [] Instant,
    [] Bytes,
    [] super::emoji::Emoji,
    [M] super::model::ModelRule<M>,
    [R] List<R>,
    [R] Nullable<R>,
);

impl<R> Nullable<R> {
    pub const fn presence(self) -> Presence<Self> {
        Presence(self)
    }
}

pub(crate) fn count(
    n: usize,
    (min, max): (Option<usize>, Option<usize>),
    low: &'static str,
    high: &'static str,
) -> Option<MofuIssue> {
    if let Some(min) = min.filter(|min| n < *min) {
        Some(MofuIssue::limited(low, min as f64))
    } else {
        let max = max.filter(|max| n > *max)?;
        Some(MofuIssue::limited(high, max as f64))
    }
}

/// A check on literal text. None of these runs an expression from the schema.
#[derive(Debug, Clone, Copy)]
pub enum Test {
    Trimmed,
    StartsWith(&'static str),
    EndsWith(&'static str),
    Includes(&'static str),
}

impl Test {
    fn violation(self, value: &str) -> Option<MofuIssue> {
        let (passed, code, expected) = match self {
            Self::Trimmed => (MofuText::is_trimmed(value), "text.trimmed", None),
            Self::StartsWith(text) => (value.starts_with(text), "text.startsWith", Some(text)),
            Self::EndsWith(text) => (value.ends_with(text), "text.endsWith", Some(text)),
            Self::Includes(text) => (value.contains(text), "text.includes", Some(text)),
        };
        (!passed).then(|| MofuIssue {
            expected: expected.map(Into::into),
            ..MofuIssue::new(code)
        })
    }
}

#[derive(Clone, Copy)]
pub struct Text {
    min: Option<usize>,
    max: Option<usize>,
    format: Option<Format>,
    tests: &'static [Test],
}

pub const fn text() -> Text {
    Text {
        min: None,
        max: None,
        format: None,
        tests: &[],
    }
}

macro_rules! formats {
    ($($name:ident => $format:ident),* $(,)?) => { $(
        pub const fn $name() -> Text {
            Text {
                format: Some(Format::$format),
                ..text()
            }
        }
    )* };
}

formats!(
    email => EMAIL,
    url => URL,
    uuid => UUID,
    date => DATE,
    time => TIME,
    date_time => DATE_TIME,
    ipv4 => IPV4,
    hostname => HOSTNAME,
    slug => SLUG,
    ulid => ULID,
    base64 => BASE64,
);

pub const fn trimmed() -> Test {
    Test::Trimmed
}

pub const fn starts_with(text: &'static str) -> Test {
    Test::StartsWith(text)
}

pub const fn ends_with(text: &'static str) -> Test {
    Test::EndsWith(text)
}

pub const fn includes(text: &'static str) -> Test {
    Test::Includes(text)
}

impl Text {
    /// The least number of code points.
    pub const fn min(mut self, count: usize) -> Self {
        self.min = Some(count);
        self
    }

    /// The greatest number of code points.
    pub const fn max(mut self, count: usize) -> Self {
        self.max = Some(count);
        self
    }

    pub const fn tests(mut self, tests: &'static [Test]) -> Self {
        self.tests = tests;
        self
    }

    /// The first rule that the text breaks.
    pub(crate) fn violation(&self, value: &str) -> Option<MofuIssue> {
        if self.min.is_some() || self.max.is_some() {
            let limits = (self.min, self.max);
            let n = value.chars().count();
            if let Some(issue) = count(n, limits, "text.minLength", "text.maxLength") {
                return Some(issue);
            }
        }
        if let Some(format) = &self.format
            && !format.accepts(value)
        {
            return Some(MofuIssue::new(format.code));
        }
        self.tests.iter().find_map(|test| test.violation(value))
    }

    /// Identifiers store one spelling of formats that ignore case.
    pub(crate) fn canonical(&self, value: String) -> String {
        match &self.format {
            Some(format) => format.canonical(value),
            None => value,
        }
    }
}

impl Rule for Text {
    type Value = str;

    fn check(&self, value: &str, issues: &mut Vec<MofuIssue>) {
        issues.extend(self.violation(value));
    }

    fn key<'a>(&self, value: &'a str) -> Key<'a> {
        match &self.format {
            Some(format) => format.key(value),
            None => Key::Bytes(value.as_bytes()),
        }
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<String> {
        input.checked_text(|text| self.violation(text), issues)
    }
}

/// Split off a minus sign and require ASCII digits after it.
fn digits(text: &str) -> Option<&str> {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let valid = !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit());
    valid.then_some(digits)
}

fn required(text: &str) -> Result<&str, MofuIssue> {
    if text.is_empty() {
        Err(MofuIssue::new("required"))
    } else {
        Ok(text)
    }
}

/// An integer that JavaScript and JSON numbers hold exactly.
pub struct Integer {
    min: Option<i64>,
    max: Option<i64>,
}

pub const fn integer() -> Integer {
    Integer {
        min: None,
        max: None,
    }
}

impl Integer {
    pub const fn min(mut self, value: i64) -> Self {
        self.min = Some(value);
        self
    }

    pub const fn max(mut self, value: i64) -> Self {
        self.max = Some(value);
        self
    }
}

impl Rule for Integer {
    type Value = i64;

    fn check(&self, value: &i64, issues: &mut Vec<MofuIssue>) {
        issues.extend(if value.unsigned_abs() > 9_007_199_254_740_991 {
            Some(MofuIssue::new("integer.unsafe"))
        } else if let Some(min) = self.min.filter(|min| value < min) {
            Some(MofuIssue::limited("integer.minimum", min as f64))
        } else {
            let max = self.max.filter(|max| value > max);
            max.map(|max| MofuIssue::limited("integer.maximum", max as f64))
        });
    }

    fn key<'a>(&self, value: &'a i64) -> Key<'a> {
        Key::Integer((*value).into())
    }

    fn parse(&self, text: &str) -> Result<i64, MofuIssue> {
        let text = required(text)?;
        digits(text).ok_or_else(|| MofuIssue::new("type.integer"))?;
        text.parse().map_err(|_| MofuIssue::new("integer.unsafe"))
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<i64> {
        let whole = input.number().filter(|n| n.fract() == 0.0);
        match whole {
            Some(n) => accept(self, n as i64, issues),
            None => input.mismatch("type.integer", issues),
        }
    }
}

/// A finite binary64 number.
pub struct Number {
    min: Option<f64>,
    max: Option<f64>,
}

pub const fn number() -> Number {
    Number {
        min: None,
        max: None,
    }
}

impl Number {
    pub const fn min(mut self, value: f64) -> Self {
        self.min = Some(value);
        self
    }

    pub const fn max(mut self, value: f64) -> Self {
        self.max = Some(value);
        self
    }
}

impl Rule for Number {
    type Value = f64;

    fn check(&self, value: &f64, issues: &mut Vec<MofuIssue>) {
        issues.extend(if !value.is_finite() {
            Some(MofuIssue::new("type.number"))
        } else if let Some(min) = self.min.filter(|min| value < min) {
            Some(MofuIssue::limited("number.minimum", min))
        } else {
            let max = self.max.filter(|max| value > max);
            max.map(|max| MofuIssue::limited("number.maximum", max))
        });
    }

    fn key<'a>(&self, value: &'a f64) -> Key<'a> {
        Key::Number(*value)
    }

    fn parse(&self, text: &str) -> Result<f64, MofuIssue> {
        let text = required(text)?;
        let syntax = || MofuIssue::new("type.number");
        // Rust also accepts words such as inf, and a point without digits on both sides.
        let digits = text.strip_prefix('-').unwrap_or(text);
        let whole = digits.split(['e', 'E']).next().unwrap_or_default();
        if !whole.starts_with(|c: char| c.is_ascii_digit()) || whole.ends_with('.') {
            return Err(syntax());
        }
        text.parse().map(unsigned_zero).map_err(|_| syntax())
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<f64> {
        match input.number() {
            Some(n) => accept(self, unsigned_zero(n), issues),
            None => input.mismatch("type.number", issues),
        }
    }
}

fn unsigned_zero(n: f64) -> f64 {
    if n == 0.0 { 0.0 } else { n }
}

pub struct Boolean;

pub const fn boolean() -> Boolean {
    Boolean
}

impl Rule for Boolean {
    type Value = bool;

    fn check(&self, _: &bool, _: &mut Vec<MofuIssue>) {}

    fn key<'a>(&self, value: &'a bool) -> Key<'a> {
        Key::Integer((*value).into())
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<bool> {
        match input.boolean() {
            None => input.mismatch("type.boolean", issues),
            value => value,
        }
    }
}

/// Text that a canonical integer has after removing extra zeros, such as `32` for `0032`.
fn without_padding(text: &str) -> Result<String, MofuIssue> {
    let digits = digits(required(text)?).ok_or_else(|| MofuIssue::new("integer.syntax"))?;
    let digits = digits.trim_start_matches('0');
    Ok(if digits.is_empty() {
        "0".to_owned()
    } else if text.starts_with('-') {
        format!("-{digits}")
    } else {
        digits.to_owned()
    })
}

/// A 64-bit integer. JSON carries it as text, because its numbers lose digits.
pub struct Wide<T> {
    range: &'static str,
    min: Option<T>,
    max: Option<T>,
}

pub const fn int64() -> Wide<i64> {
    Wide {
        range: "int64.range",
        min: None,
        max: None,
    }
}

pub const fn uint64() -> Wide<u64> {
    Wide {
        range: "uint64.range",
        min: None,
        max: None,
    }
}

impl<T: Copy> Wide<T> {
    pub const fn min(mut self, value: T) -> Self {
        self.min = Some(value);
        self
    }

    pub const fn max(mut self, value: T) -> Self {
        self.max = Some(value);
        self
    }
}

impl<T> Rule for Wide<T>
where
    T: Copy + Ord + Into<i128> + ToString + std::str::FromStr + Sync + 'static,
{
    type Value = T;

    fn check(&self, value: &T, issues: &mut Vec<MofuIssue>) {
        if let Some(min) = self.min.filter(|min| value < min) {
            issues.push(MofuIssue::exactly_limited("wide.minimum", min.to_string()));
        } else if let Some(max) = self.max.filter(|max| value > max) {
            issues.push(MofuIssue::exactly_limited("wide.maximum", max.to_string()));
        }
    }

    fn key<'a>(&self, value: &'a T) -> Key<'a> {
        Key::Integer((*value).into())
    }

    fn parse(&self, text: &str) -> Result<T, MofuIssue> {
        let text = without_padding(text)?;
        text.parse().map_err(|_| MofuIssue::new(self.range))
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<T> {
        let Some(text) = input.text() else {
            return input.mismatch("type.text", issues);
        };
        if !is_canonical(text) {
            return input.mismatch("integer.syntax", issues);
        }
        match text.parse() {
            Ok(value) => accept(self, value, issues),
            Err(_) => input.mismatch(self.range, issues),
        }
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        Style::Text
    }
}

/// Compare canonical digits with a bound from the schema, such as `-0.50` for two fractional digits.
fn compare_bound(value: &str, bound: &str) -> Ordering {
    fn digits(text: &str) -> impl Iterator<Item = u8> + Clone {
        let digits = text.bytes().filter(u8::is_ascii_digit);
        digits.skip_while(|digit| *digit == b'0')
    }
    let (a, b) = (digits(value), digits(bound));
    let size = a.clone().count().cmp(&b.clone().count());
    let order = size.then_with(|| a.cmp(b));
    match (value.starts_with('-'), bound.starts_with('-')) {
        (true, true) => order.reverse(),
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        (false, false) => order,
    }
}

/// Bounds in the text of the schema. A decimal bound has every fractional digit of its rule.
#[derive(Clone, Copy)]
struct Literals {
    min: Option<&'static str>,
    max: Option<&'static str>,
}

impl Literals {
    const NONE: Self = Self {
        min: None,
        max: None,
    };

    fn violation(
        self,
        value: &MofuBigInteger,
        low: &'static str,
        high: &'static str,
    ) -> Option<MofuIssue> {
        let compare = |bound: &str| compare_bound(value.as_str(), bound);
        if let Some(min) = self.min.filter(|min| compare(min).is_lt()) {
            Some(MofuIssue::exactly_limited(low, min))
        } else {
            let max = self.max.filter(|max| compare(max).is_gt())?;
            Some(MofuIssue::exactly_limited(high, max))
        }
    }
}

pub struct BigInteger(Literals);

pub const fn big_integer() -> BigInteger {
    BigInteger(Literals::NONE)
}

impl BigInteger {
    pub const fn min(mut self, digits: &'static str) -> Self {
        self.0.min = Some(digits);
        self
    }

    pub const fn max(mut self, digits: &'static str) -> Self {
        self.0.max = Some(digits);
        self
    }
}

impl Rule for BigInteger {
    type Value = MofuBigInteger;

    fn check(&self, value: &MofuBigInteger, issues: &mut Vec<MofuIssue>) {
        issues.extend(self.0.violation(value, "wide.minimum", "wide.maximum"));
    }

    fn key<'a>(&self, value: &'a MofuBigInteger) -> Key<'a> {
        Key::Digits(value.as_str())
    }

    fn parse(&self, text: &str) -> Result<MofuBigInteger, MofuIssue> {
        without_padding(text).map(MofuBigInteger)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<MofuBigInteger> {
        accept(self, input.parsed(issues)?, issues)
    }
}

pub struct Decimal<const P: usize, const S: usize>(Literals);

pub const fn decimal<const P: usize, const S: usize>() -> Decimal<P, S> {
    Decimal(Literals::NONE)
}

impl<const P: usize, const S: usize> Decimal<P, S> {
    pub const fn min(mut self, value: &'static str) -> Self {
        self.0.min = Some(value);
        self
    }

    pub const fn max(mut self, value: &'static str) -> Self {
        self.0.max = Some(value);
        self
    }
}

impl<const P: usize, const S: usize> Rule for Decimal<P, S> {
    type Value = MofuDecimal<P, S>;

    fn check(&self, value: &MofuDecimal<P, S>, issues: &mut Vec<MofuIssue>) {
        let value = value.unscaled();
        issues.extend(
            self.0
                .violation(value, "decimal.minimum", "decimal.maximum"),
        );
    }

    fn key<'a>(&self, value: &'a MofuDecimal<P, S>) -> Key<'a> {
        Key::Digits(value.unscaled().as_str())
    }

    fn parse(&self, text: &str) -> Result<MofuDecimal<P, S>, MofuIssue> {
        MofuDecimal::read(required(text)?, None)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<MofuDecimal<P, S>> {
        accept(self, input.parsed(issues)?, issues)
    }
}

pub struct Instant;

pub const fn instant() -> Instant {
    Instant
}

impl Rule for Instant {
    type Value = MofuInstant;

    fn check(&self, _: &MofuInstant, _: &mut Vec<MofuIssue>) {}

    fn key<'a>(&self, value: &'a MofuInstant) -> Key<'a> {
        Key::Instant(*value)
    }

    fn parse(&self, text: &str) -> Result<MofuInstant, MofuIssue> {
        MofuInstant::read(required(text)?)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<MofuInstant> {
        input.parsed(issues)
    }
}

/// Data that JSON carries in Base64.
pub struct Bytes {
    min: Option<usize>,
    max: Option<usize>,
}

pub const fn bytes() -> Bytes {
    Bytes {
        min: None,
        max: None,
    }
}

impl Bytes {
    pub const fn min(mut self, count: usize) -> Self {
        self.min = Some(count);
        self
    }

    pub const fn max(mut self, count: usize) -> Self {
        self.max = Some(count);
        self
    }
}

impl Rule for Bytes {
    type Value = [u8];

    fn check(&self, value: &[u8], issues: &mut Vec<MofuIssue>) {
        let limits = (self.min, self.max);
        issues.extend(count(
            value.len(),
            limits,
            "bytes.minLength",
            "bytes.maxLength",
        ));
    }

    fn key<'a>(&self, value: &'a [u8]) -> Key<'a> {
        Key::Bytes(value)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<Vec<u8>> {
        let Some(text) = input.text() else {
            return input.mismatch("type.text", issues);
        };
        match read_base64(text) {
            Some(data) => accept(self, data, issues),
            None => input.mismatch("bytes.base64", issues),
        }
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        Style::Text
    }
}
