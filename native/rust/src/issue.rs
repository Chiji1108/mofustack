use std::borrow::Cow;

/// One step from the root of a value to the part that broke a rule.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MofuPathPart {
    /// A field, spelled as in the schema.
    Key(String),
    /// A position in a list.
    Index(usize),
}

/// A language with built-in messages.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuLocale {
    /// English.
    En,
    /// Japanese.
    Ja,
}

/// One broken rule. Branch on `code`, and show `message` to people.
#[derive(Debug, Clone, PartialEq)]
pub struct MofuIssue {
    /// Where the value is. An empty path means the whole value.
    pub path: Vec<MofuPathPart>,
    /// A stable identifier such as `text.maxLength`. Use an `app.` prefix for your own.
    pub code: &'static str,
    /// The violated bound, for rules that count or compare a number.
    pub limit: Option<f64>,
    /// The violated bound in full, for numbers that a float cannot hold.
    pub exact_limit: Option<Cow<'static, str>>,
    /// The field that this one was compared with.
    pub other: Option<&'static str>,
    /// The accepted text or alternatives.
    pub expected: Option<Cow<'static, str>>,
}

impl MofuIssue {
    /// An issue about the whole value. Add a field with [`at`](Self::at).
    pub fn new(code: &'static str) -> Self {
        Self {
            path: Vec::new(),
            code,
            limit: None,
            exact_limit: None,
            other: None,
            expected: None,
        }
    }

    pub(crate) fn limited(code: &'static str, limit: f64) -> Self {
        Self {
            limit: Some(limit),
            ..Self::new(code)
        }
    }

    pub(crate) fn exactly_limited(code: &'static str, limit: impl Into<Cow<'static, str>>) -> Self {
        Self {
            exact_limit: Some(limit.into()),
            ..Self::new(code)
        }
    }

    /// Whether the issue is about the field `key` or something inside it.
    pub(crate) fn concerns(&self, key: &str) -> bool {
        matches!(self.path.first(), Some(MofuPathPart::Key(first)) if first == key)
    }

    /// Put the issue inside the field `key`.
    pub fn at(mut self, key: &str) -> Self {
        self.path.insert(0, MofuPathPart::Key(key.to_owned()));
        self
    }

    /// Name what would have been accepted.
    pub fn expecting(mut self, expected: impl Into<Cow<'static, str>>) -> Self {
        self.expected = Some(expected.into());
        self
    }

    /// Name the field that this one was compared with.
    pub fn compared_to(mut self, other: &'static str) -> Self {
        self.other = Some(other);
        self
    }

    /// Fill `{limit}`, `{other}` and `{expected}` in your own text.
    pub fn format(&self, template: &str) -> String {
        let limit = match (&self.exact_limit, self.limit) {
            (Some(exact), _) => exact.to_string(),
            (None, Some(limit)) => limit.to_string(),
            (None, None) => String::new(),
        };
        template
            .replace("{limit}", &limit)
            .replace("{other}", self.other.unwrap_or_default())
            .replace("{expected}", self.expected.as_deref().unwrap_or_default())
    }

    /// The built-in text, or the code itself for issues that your application adds.
    pub fn message(&self, locale: MofuLocale) -> String {
        let (en, ja) = crate::messages::find(self.code).unwrap_or((self.code, self.code));
        self.format(match locale {
            MofuLocale::En => en,
            MofuLocale::Ja => ja,
        })
    }
}

/// Move issues about a part into the value that contains it.
pub(crate) fn nest(issues: &mut [MofuIssue], part: impl Fn() -> MofuPathPart) {
    for issue in issues {
        issue.path.insert(0, part());
    }
}

/// Every rule that a value broke.
#[derive(Debug, Clone, PartialEq)]
pub struct MofuValidationError {
    /// At least one issue, in the order of the schema.
    pub issues: Vec<MofuIssue>,
}

impl MofuValidationError {
    /// Succeed when there is nothing to report.
    pub fn from_issues(issues: Vec<MofuIssue>) -> Result<(), Self> {
        if issues.is_empty() {
            Ok(())
        } else {
            Err(Self { issues })
        }
    }
}

impl From<MofuIssue> for MofuValidationError {
    fn from(issue: MofuIssue) -> Self {
        Self {
            issues: vec![issue],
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

#[cfg(feature = "json")]
mod json {
    use super::{MofuIssue, MofuPathPart, MofuValidationError};
    use serde_core::ser::{Serialize, SerializeMap, Serializer};

    impl Serialize for MofuPathPart {
        fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
            match self {
                Self::Key(key) => out.serialize_str(key),
                Self::Index(index) => index.serialize(out),
            }
        }
    }

    impl Serialize for MofuIssue {
        fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
            let mut map = out.serialize_map(None)?;
            map.serialize_entry("path", &self.path)?;
            map.serialize_entry("code", self.code)?;
            if let Some(limit) = self.limit {
                map.serialize_entry("limit", &limit)?;
            }
            if let Some(limit) = &self.exact_limit {
                map.serialize_entry("exactLimit", limit)?;
            }
            if let Some(other) = self.other {
                map.serialize_entry("other", other)?;
            }
            if let Some(expected) = &self.expected {
                map.serialize_entry("expected", expected)?;
            }
            map.end()
        }
    }

    impl Serialize for MofuValidationError {
        fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
            let mut map = out.serialize_map(Some(1))?;
            map.serialize_entry("issues", &self.issues)?;
            map.end()
        }
    }
}
