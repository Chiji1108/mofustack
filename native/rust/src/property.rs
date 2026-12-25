use crate::codegen::{Key, Operand, Rule};
use crate::issue::nest;
use crate::{MofuIssue, MofuPathPart, MofuValidationError};
use std::borrow::Borrow;

/// The name and the rules of one field, such as `Event::TITLE`.
///
/// Use it to check a single input before the whole model exists. A successful check allocates nothing.
pub struct MofuProperty<T: ToOwned + ?Sized + 'static> {
    /// The field name in the schema and in JSON.
    pub name: &'static str,
    pub(crate) rule: &'static dyn Rule<Value = T>,
}

impl<T: ToOwned + ?Sized> Clone for MofuProperty<T> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<T: ToOwned + ?Sized> Copy for MofuProperty<T> {}

impl<T: ToOwned + ?Sized> std::fmt::Debug for MofuProperty<T> {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        out.debug_tuple("MofuProperty").field(&self.name).finish()
    }
}

impl<T: ToOwned> MofuProperty<T> {
    /// Check a value of this field.
    pub fn validate(&self, value: impl Borrow<T>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.borrow())
    }
}

impl MofuProperty<str> {
    /// Check a value of this field.
    pub fn validate(&self, value: impl AsRef<str>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.as_ref())
    }
}

impl<T: Clone> MofuProperty<[T]> {
    /// Check a value of this field.
    pub fn validate(&self, value: impl AsRef<[T]>) -> Result<(), MofuValidationError> {
        self.validate_ref(value.as_ref())
    }
}

impl<T: ToOwned + ?Sized> MofuProperty<T> {
    fn validate_ref(&self, value: &T) -> Result<(), MofuValidationError> {
        let mut issues = Vec::new();
        self.collect(value, &mut issues);
        MofuValidationError::from_issues(issues)
    }

    /// Whether two values mean the same in this field. UUIDs ignore case, and `09:00` is `09:00:00`.
    pub fn same_value(&self, a: &T, b: &T) -> bool {
        self.rule.same(a, b)
    }

    /// An issue of your own about this field, such as `app.taken`.
    pub fn issue(&self, code: &'static str) -> MofuIssue {
        MofuIssue::new(code).at(self.name)
    }

    /// The issues about this field and anything inside it.
    pub fn issues_in<'a>(
        &self,
        issues: &'a [MofuIssue],
    ) -> impl Iterator<Item = &'a MofuIssue> + use<'a, T> {
        let name = self.name;
        issues.iter().filter(move |issue| issue.concerns(name))
    }

    pub(crate) fn collect(&self, value: &T, issues: &mut Vec<MofuIssue>) {
        let start = issues.len();
        self.rule.check(value, issues);
        self.place(&mut issues[start..]);
    }

    /// Put issues about the value under the name of this field.
    pub(crate) fn place(&self, issues: &mut [MofuIssue]) {
        nest(issues, || MofuPathPart::Key(self.name.to_owned()));
    }

    #[doc(hidden)]
    pub fn operand<'a>(&self, value: Option<&'a T>) -> Operand<'a> {
        Operand {
            name: self.name,
            key: value.map_or(Key::Missing, |value| self.rule.key(value)),
        }
    }

    #[doc(hidden)]
    pub fn compare(&self, a: &T, b: &T) -> std::cmp::Ordering {
        self.rule.key(a).compare(self.rule.key(b))
    }
}

/// A form field that holds text while its model holds a number or an instant.
pub struct MofuControl<T: ToOwned + 'static> {
    pub(crate) property: MofuProperty<T>,
}

impl<T: ToOwned> Clone for MofuControl<T> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<T: ToOwned> Copy for MofuControl<T> {}

impl<T: ToOwned> std::fmt::Debug for MofuControl<T> {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        out.debug_tuple("MofuControl").field(&self.name()).finish()
    }
}

impl<T: ToOwned> MofuControl<T> {
    /// The field name in the schema and in JSON.
    pub fn name(&self) -> &'static str {
        self.property.name
    }

    /// An issue of your own about this field, such as `app.taken`.
    pub fn issue(&self, code: &'static str) -> MofuIssue {
        self.property.issue(code)
    }

    /// The issues about this field.
    pub fn issues_in<'a>(
        &self,
        issues: &'a [MofuIssue],
    ) -> impl Iterator<Item = &'a MofuIssue> + use<'a, T> {
        self.property.issues_in(issues)
    }

    /// Read the text as a value of the model.
    pub fn parse(&self, text: &str) -> Result<T::Owned, MofuValidationError> {
        let mut issues = Vec::new();
        self.read(text, &mut issues)
            .ok_or(MofuValidationError { issues })
    }

    /// Check the text without keeping the value.
    pub fn validate(&self, text: &str) -> Result<(), MofuValidationError> {
        self.parse(text).map(|_| ())
    }

    pub(crate) fn read(&self, text: &str, issues: &mut Vec<MofuIssue>) -> Option<T::Owned> {
        let start = issues.len();
        match self.property.rule.parse(text) {
            Ok(value) => {
                self.property.collect(value.borrow(), issues);
                (start == issues.len()).then_some(value)
            }
            Err(issue) => {
                issues.push(issue.at(self.name()));
                None
            }
        }
    }

    #[doc(hidden)]
    pub fn operand<'a>(&self, value: Option<&'a T>) -> Operand<'a> {
        self.property.operand(value)
    }
}
