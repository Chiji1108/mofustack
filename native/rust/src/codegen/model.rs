#[cfg(feature = "json")]
use super::json::{
    Input, Payload, Reader, Wire, read_object, read_variant, write_object, write_variant,
};
use super::key::{Key, Op, Operand};
use super::rule::Rule;
use super::scalars::Text;
use crate::{MofuControl, MofuDraft, MofuIssue, MofuProperty, MofuValidationError};
use std::marker::PhantomData;

/// Any generated type that a field can hold.
pub trait Model: Clone + 'static {
    type Kind: Kind<Self>;
}

/// What the four shapes of generated types have in common.
pub trait Kind<M> {
    fn collect(value: &M, issues: &mut Vec<MofuIssue>);
    fn same(a: &M, b: &M) -> bool;

    fn key(_: &M) -> Key<'_> {
        Key::Opaque
    }

    #[cfg(feature = "json")]
    fn read(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M>;

    #[cfg(feature = "json")]
    fn write<S: serde_core::Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error>;
}

/// The value of a field in JSON. Only this crate and `Model` provide it.
#[cfg(not(feature = "json"))]
pub trait Wire {}
#[cfg(not(feature = "json"))]
impl<T: ?Sized> Wire for T {}

pub struct ModelRule<M>(PhantomData<fn() -> M>);

pub const fn model<M: Model>() -> ModelRule<M> {
    ModelRule(PhantomData)
}

impl<M: Model> Rule for ModelRule<M> {
    type Value = M;

    fn check(&self, value: &M, issues: &mut Vec<MofuIssue>) {
        M::Kind::collect(value, issues);
    }

    fn key<'a>(&self, value: &'a M) -> Key<'a> {
        M::Kind::key(value)
    }

    fn same(&self, a: &M, b: &M) -> bool {
        M::Kind::same(a, b)
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
        M::Kind::read(input, issues)
    }
}

/// Runs over the fields of a struct, or over the fields of two at the same time.
pub trait Visitor {
    fn add<T: ToOwned + Wire + ?Sized>(&mut self, property: &MofuProperty<T>, value: &T, other: &T);
}

/// A generated struct.
pub trait Object: Clone + 'static {
    /// Add every field in the order of the schema.
    fn visit(&self, other: &Self, fields: &mut impl Visitor);

    /// Compare fields with each other, after all of them were checked.
    fn relate(&self, _: &mut Collector<'_>) {}

    #[cfg(feature = "json")]
    fn read(_: &mut Reader<'_, '_>) -> Option<Self> {
        unreadable()
    }
}

/// A feature of this crate can be on because of another dependency, but only the generator writes readers.
#[cfg(feature = "json")]
fn unreadable() -> ! {
    unreachable!("This model was generated with codecs: false")
}

/// Gathers the issues of one struct or form.
pub struct Collector<'a> {
    issues: &'a mut Vec<MofuIssue>,
    start: usize,
    /// Where the issues of single fields end and those of comparisons begin.
    end: usize,
}

impl<'a> Collector<'a> {
    fn new(issues: &'a mut Vec<MofuIssue>) -> Self {
        let start = issues.len();
        Self {
            issues,
            start,
            end: start,
        }
    }

    /// Check a field that a form stores as it is.
    pub fn check<T: ToOwned + ?Sized>(&mut self, property: &MofuProperty<T>, value: &T) {
        property.collect(value, self.issues);
        self.end = self.issues.len();
    }

    /// Check a field that a form stores as text.
    pub fn read<T: ToOwned>(&mut self, control: &MofuControl<T>, text: &str) -> Option<T::Owned> {
        let value = control.read(text, self.issues);
        self.end = self.issues.len();
        value
    }

    /// Report a broken comparison, unless one of the fields is already wrong by itself.
    pub fn compare(&mut self, left: Operand<'_>, op: Op, right: Operand<'_>) {
        let Some(issue) = op.violation(left, right) else {
            return;
        };
        let fields = &self.issues[self.start..self.end];
        let sound = |name| !fields.iter().any(|issue| issue.concerns(name));
        if sound(left.name) && sound(right.name) {
            self.issues.push(issue);
        }
    }
}

impl Visitor for Collector<'_> {
    fn add<T: ToOwned + Wire + ?Sized>(&mut self, property: &MofuProperty<T>, value: &T, _: &T) {
        self.check(property, value);
    }
}

struct Changes(Vec<&'static str>);

impl Visitor for Changes {
    fn add<T: ToOwned + Wire + ?Sized>(
        &mut self,
        property: &MofuProperty<T>,
        value: &T,
        other: &T,
    ) {
        if !property.same_value(value, other) {
            self.0.push(property.name);
        }
    }
}

pub fn changed_fields<M: Object>(value: &M, other: &M) -> Vec<&'static str> {
    let mut changes = Changes(Vec::new());
    value.visit(other, &mut changes);
    changes.0
}

pub struct ObjectKind;

impl<M: Object> Kind<M> for ObjectKind {
    fn collect(value: &M, issues: &mut Vec<MofuIssue>) {
        let mut fields = Collector::new(issues);
        value.visit(value, &mut fields);
        value.relate(&mut fields);
    }

    fn same(a: &M, b: &M) -> bool {
        changed_fields(a, b).is_empty()
    }

    #[cfg(feature = "json")]
    fn read(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
        read_object(input, issues)
    }

    #[cfg(feature = "json")]
    fn write<S: serde_core::Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
        write_object(value, out)
    }
}

/// Receives the case that a tagged enum holds.
pub trait Cases {
    fn object<M: Object>(&mut self, name: &'static str, value: &M, other: &M);
    fn empty(&mut self, name: &'static str);
}

/// A generated enum with a struct in each case. Its JSON is the struct with a tag beside the fields.
pub trait Variant: Clone + 'static {
    const TAG: &'static str;
    const CASES: &'static [&'static str];

    /// Pass on the case that both values hold. Do nothing if they differ.
    fn visit(&self, other: &Self, case: &mut impl Cases);

    #[cfg(feature = "json")]
    fn read(_: &str, _: Payload<'_, '_>) -> Option<Self> {
        unreadable()
    }
}

impl Cases for Vec<MofuIssue> {
    fn object<M: Object>(&mut self, _: &'static str, value: &M, _: &M) {
        ObjectKind::collect(value, self);
    }

    fn empty(&mut self, _: &'static str) {}
}

/// Whether two values hold the same case with the same meaning.
struct SameCase(bool);

impl Cases for SameCase {
    fn object<M: Object>(&mut self, _: &'static str, value: &M, other: &M) {
        self.0 = ObjectKind::same(value, other);
    }

    fn empty(&mut self, _: &'static str) {
        self.0 = true;
    }
}

pub struct VariantKind;

impl<M: Variant> Kind<M> for VariantKind {
    fn collect(value: &M, issues: &mut Vec<MofuIssue>) {
        value.visit(value, issues);
    }

    fn same(a: &M, b: &M) -> bool {
        let mut same = SameCase(false);
        a.visit(b, &mut same);
        same.0
    }

    #[cfg(feature = "json")]
    fn read(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
        read_variant(input, issues)
    }

    #[cfg(feature = "json")]
    fn write<S: serde_core::Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
        write_variant(value, out)
    }
}

/// A generated enum without data.
pub trait Enumeration: Copy + PartialEq + 'static {
    const CASES: &'static [Self];

    fn wire(self) -> &'static str;
}

pub struct EnumKind;

impl<M: Enumeration> Kind<M> for EnumKind {
    fn collect(_: &M, _: &mut Vec<MofuIssue>) {}

    fn same(a: &M, b: &M) -> bool {
        a == b
    }

    fn key(value: &M) -> Key<'_> {
        Key::Bytes(value.wire().as_bytes())
    }

    #[cfg(feature = "json")]
    fn read(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
        let Some(text) = input.text() else {
            return input.mismatch("type.text", issues);
        };
        let found = M::CASES.iter().find(|case| case.wire() == text);
        if found.is_none() {
            let names: Vec<_> = M::CASES.iter().map(|case| case.wire()).collect();
            issues.push(MofuIssue::new("enum.value").expecting(names.join(", ")));
        }
        found.copied()
    }

    #[cfg(feature = "json")]
    fn write<S: serde_core::Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_str(value.wire())
    }
}

/// A generated type around checked text, such as an ID.
pub trait Brand: Clone + 'static {
    const RULE: Text;

    /// Wrap text that passed the rule in its canonical spelling.
    fn wrap(text: String) -> Self;
    fn text(&self) -> &str;
}

/// Check text and wrap it.
pub fn brand_text<M: Brand>(text: String) -> Result<M, MofuValidationError> {
    match M::RULE.violation(&text) {
        Some(issue) => Err(issue.into()),
        None => Ok(M::wrap(M::RULE.canonical(text))),
    }
}

pub fn check_brand<M: Brand>(text: &str) -> Result<(), MofuValidationError> {
    MofuValidationError::from_issues(M::RULE.violation(text).into_iter().collect())
}

pub struct TextKind;

impl<M: Brand> Kind<M> for TextKind {
    fn collect(_: &M, _: &mut Vec<MofuIssue>) {}

    fn same(a: &M, b: &M) -> bool {
        Self::key(a).same(Self::key(b))
    }

    fn key(value: &M) -> Key<'_> {
        M::RULE.key(value.text())
    }

    #[cfg(feature = "json")]
    fn read(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
        let text = input.checked_text(|text| M::RULE.violation(text), issues)?;
        Some(M::wrap(M::RULE.canonical(text)))
    }

    #[cfg(feature = "json")]
    fn write<S: serde_core::Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_str(value.text())
    }
}

pub fn collect<M: Model>(value: &M) -> Vec<MofuIssue> {
    let mut issues = Vec::new();
    M::Kind::collect(value, &mut issues);
    issues
}

pub fn same<M: Model>(a: &M, b: &M) -> bool {
    M::Kind::same(a, b)
}

pub fn validate<M: Model>(
    value: &M,
    extra: impl FnOnce(&M) -> Vec<MofuIssue>,
) -> Result<(), MofuValidationError> {
    MofuValidationError::from_issues(collect(value))?;
    MofuValidationError::from_issues(extra(value))
}

/// Every issue of a form, from both text and typed fields.
pub fn check_draft<D: MofuDraft>(draft: &D) -> Result<(), MofuValidationError> {
    let mut issues = Vec::new();
    draft.collect(&mut Collector::new(&mut issues));
    MofuValidationError::from_issues(issues)
}

pub fn convert<D: MofuDraft>(draft: D) -> Result<D::Model, MofuValidationError> {
    check_draft(&draft)?;
    draft.convert()
}
