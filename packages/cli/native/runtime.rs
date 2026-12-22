// @if json
use serde::{Deserialize, Serialize};
use serde_json::Value;
// @end

// @models

// Shared validation

// @if json
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
#[serde(untagged)]
// @else
#[derive(Debug, Clone, PartialEq, Eq, Default)]
// @end
pub enum MofuField<T> {
    #[default]
    Missing,
    Value(T),
}

impl<T> MofuField<T> {
    pub fn is_missing(&self) -> bool {
        matches!(self, Self::Missing)
    }

    pub fn supplied(&self) -> Option<&T> {
        match self {
            Self::Missing => None,
            Self::Value(value) => Some(value),
        }
    }
}

// @if json
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
// @else
#[derive(Debug, Clone, PartialEq, Eq)]
// @end
pub enum MofuPathPart {
    Key(String),
    Index(usize),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuLocale {
    En,
    Ja,
}

// @if json
#[derive(Debug, Clone, PartialEq, Serialize)]
// @else
#[derive(Debug, Clone, PartialEq)]
// @end
pub struct MofuIssue {
    pub path: Vec<MofuPathPart>,
    pub code: &'static str,
    // @if json
    #[serde(skip_serializing_if = "Option::is_none")]
    // @end
    pub limit: Option<f64>,
    // @if json
    #[serde(skip_serializing_if = "Option::is_none")]
    // @end
    pub other: Option<&'static str>,
    // @if json
    #[serde(rename = "exactLimit", skip_serializing_if = "Option::is_none")]
    // @end
    pub exact_limit: Option<&'static str>,
    // @if json
    #[serde(skip_serializing_if = "Option::is_none")]
    // @end
    pub expected: Option<&'static str>,
}

impl MofuIssue {
    pub fn new(code: &'static str) -> Self {
        Self {
            path: Vec::new(),
            code,
            limit: None,
            other: None,
            exact_limit: None,
            expected: None,
        }
    }

    pub fn at(mut self, key: &str) -> Self {
        self.path.insert(0, MofuPathPart::Key(key.to_owned()));
        self
    }

    pub fn expecting(mut self, expected: &'static str) -> Self {
        self.expected = Some(expected);
        self
    }

    pub fn compared_to(mut self, other: &'static str) -> Self {
        self.other = Some(other);
        self
    }

    pub fn format(&self, template: &str) -> String {
        template
            .replace(
                "{limit}",
                &self
                    .exact_limit
                    .map(str::to_owned)
                    .or_else(|| self.limit.map(|n| n.to_string()))
                    .unwrap_or_default(),
            )
            .replace("{other}", self.other.unwrap_or_default())
            .replace("{expected}", self.expected.unwrap_or_default())
    }

    pub fn message(&self, locale: MofuLocale) -> String {
        let (en, ja) = match self.code {
            // @messages
            _ => (self.code, self.code),
        };
        self.format(if locale == MofuLocale::Ja { ja } else { en })
    }
}

// @if json
#[derive(Debug, Clone, PartialEq, Serialize)]
// @else
#[derive(Debug, Clone, PartialEq)]
// @end
pub struct MofuValidationError {
    pub issues: Vec<MofuIssue>,
}

impl MofuValidationError {
    pub fn from_issues(issues: Vec<MofuIssue>) -> Result<(), Self> {
        if issues.is_empty() {
            Ok(())
        } else {
            Err(Self { issues })
        }
    }
}

impl std::fmt::Display for MofuValidationError {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        for (i, issue) in self.issues.iter().enumerate() {
            if i > 0 {
                writeln!(out)?;
            }
            write!(out, "$")?;
            for part in &issue.path {
                match part {
                    MofuPathPart::Key(key) => write!(out, ".{key}")?,
                    MofuPathPart::Index(index) => write!(out, "[{index}]")?,
                }
            }
            write!(out, " [{}] {}", issue.code, issue.message(MofuLocale::En))?;
        }
        Ok(())
    }
}

impl std::error::Error for MofuValidationError {}

// @if conversions
#[allow(dead_code)]
fn mofu_error(code: &'static str) -> MofuValidationError {
    MofuValidationError {
        issues: vec![MofuIssue::new(code)],
    }
}
// @end

/// A borrowed validator. Successful checks do not allocate a path, copy a model or encode it.
pub struct MofuProperty<T: ToOwned + ?Sized> {
    pub name: &'static str,
    check: fn(&T, &mut Vec<MofuIssue>),
    same: fn(&T, &T) -> bool,
    // @if wireFields
    read: fn(MofuInput<'_>) -> Option<T::Owned>,
    // @end
}

impl<T: ToOwned> MofuProperty<T> {
    pub fn validate(&self, value: impl std::borrow::Borrow<T>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.borrow())
    }
}

impl MofuProperty<str> {
    pub fn validate(&self, value: impl AsRef<str>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.as_ref())
    }
}

impl<T: Clone> MofuProperty<[T]> {
    pub fn validate(&self, value: impl AsRef<[T]>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.as_ref())
    }
}

impl<T: ToOwned + ?Sized> MofuProperty<T> {
    pub fn same_value(&self, a: &T, b: &T) -> bool {
        (self.same)(a, b)
    }

    pub fn issue(&self, code: &'static str) -> MofuIssue {
        MofuIssue::new(code).at(self.name)
    }

    fn validate_ref(&self, value: &T) -> Result<(), MofuValidationError> {
        let mut issues = Vec::new();
        self.collect(value, &mut issues);
        MofuValidationError::from_issues(issues)
    }

    pub fn issues_in<'a>(
        &self,
        issues: &'a [MofuIssue],
    ) -> impl Iterator<Item = &'a MofuIssue> + use<'a, T> {
        let name = self.name;
        issues.iter().filter(
            move |issue| matches!(issue.path.first(), Some(MofuPathPart::Key(key)) if key == name),
        )
    }

    // @if comparisons
    fn checked<'a>(&self, value: &'a T, issues: &mut Vec<MofuIssue>) -> Option<&'a T> {
        let start = issues.len();
        self.collect(value, issues);
        (start == issues.len()).then_some(value)
    }

    // @end
    fn collect(&self, value: &T, issues: &mut Vec<MofuIssue>) {
        let start = issues.len();
        (self.check)(value, issues);
        for issue in &mut issues[start..] {
            issue
                .path
                .insert(0, MofuPathPart::Key(self.name.to_owned()));
        }
    }
}

// @if orderNumber
fn mofu_cmp_number(a: f64, b: f64) -> std::cmp::Ordering {
    if a == b {
        std::cmp::Ordering::Equal
    } else {
        a.total_cmp(&b)
    }
}

// @end
// @if orderOptional
fn mofu_cmp_optional<T>(
    a: Option<&T>,
    b: Option<&T>,
    compare: fn(&T, &T) -> std::cmp::Ordering,
) -> std::cmp::Ordering {
    use std::cmp::Ordering::*;
    match (a, b) {
        (None, None) => Equal,
        (None, Some(_)) => Less,
        (Some(_), None) => Greater,
        (Some(x), Some(y)) => compare(x, y),
    }
}

// @end
// @if sameOptional
fn mofu_same_optional<T>(a: &Option<T>, b: &Option<T>, same: fn(&T, &T) -> bool) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => same(a, b),
        (None, None) => true,
        _ => false,
    }
}

// @end
// @if sameField
fn mofu_same_field<T>(a: &MofuField<T>, b: &MofuField<T>, same: fn(&T, &T) -> bool) -> bool {
    match (a, b) {
        (MofuField::Value(a), MofuField::Value(b)) => same(a, b),
        (MofuField::Missing, MofuField::Missing) => true,
        _ => false,
    }
}

// @end
// @if sameList
fn mofu_same_list<T>(a: &[T], b: &[T], same: fn(&T, &T) -> bool) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| same(x, y))
}

// @end
#[allow(dead_code)]
fn mofu_bounds(
    n: f64,
    min: Option<f64>,
    max: Option<f64>,
    low: &'static str,
    high: &'static str,
) -> Option<MofuIssue> {
    let (code, limit) = if min.is_some_and(|m| n < m) {
        (low, min)
    } else if max.is_some_and(|m| n > m) {
        (high, max)
    } else {
        return None;
    };
    Some(MofuIssue {
        limit,
        ..MofuIssue::new(code)
    })
}

#[allow(dead_code)]
fn mofu_text(
    value: &str,
    min: Option<i64>,
    max: Option<i64>,
    _format: Option<&'static str>,
) -> Option<MofuIssue> {
    if min.is_some() || max.is_some() {
        let issue = mofu_bounds(
            value.chars().count() as f64,
            min.map(|m| m as f64),
            max.map(|m| m as f64),
            "text.minLength",
            "text.maxLength",
        );
        if issue.is_some() {
            return issue;
        }
    }
    // @if formats
    if let Some(code) = _format
        && !mofu_format(code, value)
    {
        return Some(MofuIssue::new(code));
    }
    // @end
    None
}

#[allow(dead_code)]
fn mofu_integer(value: i64, min: Option<i64>, max: Option<i64>) -> Option<MofuIssue> {
    if value.unsigned_abs() > 9_007_199_254_740_991 {
        return Some(MofuIssue::new("integer.unsafe"));
    }
    mofu_bounds(
        value as f64,
        min.map(|m| m as f64),
        max.map(|m| m as f64),
        "integer.minimum",
        "integer.maximum",
    )
}

#[allow(dead_code)]
fn mofu_number(value: f64, min: Option<f64>, max: Option<f64>) -> Option<MofuIssue> {
    if !value.is_finite() {
        return Some(MofuIssue::new("type.number"));
    }
    mofu_bounds(value, min, max, "number.minimum", "number.maximum")
}

#[allow(dead_code)]
fn mofu_array<T>(
    items: &[T],
    size: fn(usize) -> Option<MofuIssue>,
    check: impl Fn(&T, &mut Vec<MofuIssue>),
    issues: &mut Vec<MofuIssue>,
) {
    issues.extend(size(items.len()));
    for (i, item) in items.iter().enumerate() {
        let start = issues.len();
        check(item, issues);
        for issue in &mut issues[start..] {
            issue.path.insert(0, MofuPathPart::Index(i));
        }
    }
}
