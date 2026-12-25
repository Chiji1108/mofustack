#[cfg(feature = "json")]
use super::json::{Input, Style};
use super::key::Key;
use crate::issue::nest;
use crate::{MofuControl, MofuField, MofuIssue, MofuPathPart, MofuProperty};
use std::borrow::Borrow;

/// The type that a struct stores for the values of a rule.
pub type Owned<R> = <<R as Rule>::Value as ToOwned>::Owned;

/// One field of the schema. The same object checks a value, compares it, reads it from JSON and
/// reads it from the text of an input.
pub trait Rule: Sync {
    type Value: ToOwned + ?Sized + 'static;

    /// Report what is wrong. Paths start at this value.
    fn check(&self, value: &Self::Value, issues: &mut Vec<MofuIssue>);

    fn key<'a>(&self, _: &'a Self::Value) -> Key<'a> {
        Key::Opaque
    }

    fn same(&self, a: &Self::Value, b: &Self::Value) -> bool {
        self.key(a).same(self.key(b))
    }

    /// Read the text of an input. Only numbers and instants have one.
    fn parse(&self, _: &str) -> Result<<Self::Value as ToOwned>::Owned, MofuIssue> {
        Err(MofuIssue::new("type.text"))
    }

    #[cfg(feature = "json")]
    fn read(
        &self,
        input: Input<'_>,
        issues: &mut Vec<MofuIssue>,
    ) -> Option<<Self::Value as ToOwned>::Owned>;

    /// Whether JSON leaves the key out.
    #[cfg(feature = "json")]
    fn absent(&self, _: &Self::Value) -> bool {
        false
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        Style::Plain
    }
}

/// Report through `check` and keep the value only if nothing was wrong.
#[cfg(feature = "json")]
pub(crate) fn accept<R: Rule + ?Sized>(
    rule: &R,
    value: Owned<R>,
    issues: &mut Vec<MofuIssue>,
) -> Option<Owned<R>> {
    let start = issues.len();
    rule.check(value.borrow(), issues);
    (start == issues.len()).then_some(value)
}

pub const fn property<T: ToOwned + ?Sized>(
    name: &'static str,
    rule: &'static dyn Rule<Value = T>,
) -> MofuProperty<T> {
    MofuProperty { name, rule }
}

pub const fn control<T: ToOwned>(property: MofuProperty<T>) -> MofuControl<T> {
    MofuControl { property }
}

/// A key that can be left out.
pub struct Optional<R>(pub(crate) R);

/// A value that can be null.
pub struct Nullable<R>(pub(crate) R);

/// A key that can be left out or hold null, which `Option` alone cannot tell apart.
pub struct Presence<R>(pub(crate) R);

/// An ordered list.
pub struct List<R> {
    pub(crate) items: R,
    pub(crate) min: Option<usize>,
    pub(crate) max: Option<usize>,
}

impl<R> List<R> {
    pub const fn min(mut self, count: usize) -> Self {
        self.min = Some(count);
        self
    }

    pub const fn max(mut self, count: usize) -> Self {
        self.max = Some(count);
        self
    }
}

fn same_option<R: Rule>(rule: &R, a: Option<&Owned<R>>, b: Option<&Owned<R>>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => rule.same(a.borrow(), b.borrow()),
        (None, None) => true,
        _ => false,
    }
}

fn parse_blank<R: Rule>(rule: &R, text: &str) -> Result<Option<Owned<R>>, MofuIssue> {
    if text.is_empty() {
        Ok(None)
    } else {
        rule.parse(text).map(Some)
    }
}

impl<R: Rule> Rule for Optional<R>
where
    Owned<R>: Clone,
{
    type Value = Option<Owned<R>>;

    fn check(&self, value: &Self::Value, issues: &mut Vec<MofuIssue>) {
        if let Some(value) = value {
            self.0.check(value.borrow(), issues);
        }
    }

    fn key<'a>(&self, value: &'a Self::Value) -> Key<'a> {
        let key = |value: &'a Owned<R>| self.0.key(value.borrow());
        value.as_ref().map_or(Key::Missing, key)
    }

    fn same(&self, a: &Self::Value, b: &Self::Value) -> bool {
        same_option(&self.0, a.as_ref(), b.as_ref())
    }

    fn parse(&self, text: &str) -> Result<Self::Value, MofuIssue> {
        parse_blank(&self.0, text)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<Self::Value> {
        if input.raw.is_none() {
            Some(None)
        } else {
            self.0.read(input, issues).map(Some)
        }
    }

    #[cfg(feature = "json")]
    fn absent(&self, value: &Self::Value) -> bool {
        value.is_none()
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        self.0.style()
    }
}

impl<R: Rule> Rule for Nullable<R>
where
    Owned<R>: Clone,
{
    type Value = Option<Owned<R>>;

    fn check(&self, value: &Self::Value, issues: &mut Vec<MofuIssue>) {
        if let Some(value) = value {
            self.0.check(value.borrow(), issues);
        }
    }

    fn key<'a>(&self, value: &'a Self::Value) -> Key<'a> {
        let key = |value: &'a Owned<R>| self.0.key(value.borrow());
        value.as_ref().map_or(Key::Null, key)
    }

    fn same(&self, a: &Self::Value, b: &Self::Value) -> bool {
        same_option(&self.0, a.as_ref(), b.as_ref())
    }

    fn parse(&self, text: &str) -> Result<Self::Value, MofuIssue> {
        parse_blank(&self.0, text)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<Self::Value> {
        if input.is_null() {
            Some(None)
        } else {
            self.0.read(input, issues).map(Some)
        }
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        self.0.style()
    }
}

impl<R: Rule> Rule for Presence<R>
where
    Owned<R>: Clone,
{
    type Value = MofuField<Owned<R>>;

    fn check(&self, value: &Self::Value, issues: &mut Vec<MofuIssue>) {
        if let Some(value) = value.supplied() {
            self.0.check(value.borrow(), issues);
        }
    }

    fn key<'a>(&self, value: &'a Self::Value) -> Key<'a> {
        let key = |value: &'a Owned<R>| self.0.key(value.borrow());
        value.supplied().map_or(Key::Missing, key)
    }

    fn same(&self, a: &Self::Value, b: &Self::Value) -> bool {
        same_option(&self.0, a.supplied(), b.supplied())
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<Self::Value> {
        if input.raw.is_none() {
            Some(MofuField::Missing)
        } else {
            self.0.read(input, issues).map(MofuField::Value)
        }
    }

    #[cfg(feature = "json")]
    fn absent(&self, value: &Self::Value) -> bool {
        value.is_missing()
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        self.0.style()
    }
}

impl<R: Rule> Rule for List<R>
where
    Owned<R>: Clone,
{
    type Value = [Owned<R>];

    fn check(&self, value: &Self::Value, issues: &mut Vec<MofuIssue>) {
        let limits = (self.min, self.max);
        issues.extend(super::scalars::count(
            value.len(),
            limits,
            "array.minItems",
            "array.maxItems",
        ));
        for (i, item) in value.iter().enumerate() {
            let start = issues.len();
            self.items.check(item.borrow(), issues);
            nest(&mut issues[start..], || MofuPathPart::Index(i));
        }
    }

    fn same(&self, a: &Self::Value, b: &Self::Value) -> bool {
        let same = |(a, b): (&Owned<R>, &Owned<R>)| self.items.same(a.borrow(), b.borrow());
        a.len() == b.len() && a.iter().zip(b).all(same)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<Vec<Owned<R>>> {
        let values = input.array(issues)?;
        let limits = (self.min, self.max);
        issues.extend(super::scalars::count(
            values.len(),
            limits,
            "array.minItems",
            "array.maxItems",
        ));
        let mut items = Vec::with_capacity(values.len());
        for (i, value) in values.iter().enumerate() {
            let start = issues.len();
            items.extend(self.items.read(input.inside(Some(value)), issues));
            nest(&mut issues[start..], || MofuPathPart::Index(i));
        }
        Some(items)
    }

    #[cfg(feature = "json")]
    fn style(&self) -> Style {
        self.items.style()
    }
}
