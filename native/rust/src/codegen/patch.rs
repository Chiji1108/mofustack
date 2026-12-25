use super::model::{Model, Object, changed_fields, collect};
use crate::{MofuField, MofuIssue, MofuValidationError};

/// A field of a patch, which changes a field of type `T` in the saved value.
pub trait Change<T> {
    /// Overwrite the saved field if the patch holds a change.
    fn apply(self, current: &mut T);

    /// Hold the new value of the saved field. Fails for a removed key.
    fn hold(&mut self, value: &T) -> Result<(), &'static str>;
}

const UNSET: &str = "patch.unset";

// A required field.
impl<T: Clone> Change<T> for Option<T> {
    fn apply(self, current: &mut T) {
        if let Some(value) = self {
            *current = value;
        }
    }

    fn hold(&mut self, value: &T) -> Result<(), &'static str> {
        *self = Some(value.clone());
        Ok(())
    }
}

// An optional field. The patch cannot tell "leave it" from "remove it".
impl<T: Clone> Change<Option<T>> for Option<T> {
    fn apply(self, current: &mut Option<T>) {
        if self.is_some() {
            *current = self;
        }
    }

    fn hold(&mut self, value: &Option<T>) -> Result<(), &'static str> {
        self.clone_from(value);
        value.as_ref().map(|_| ()).ok_or(UNSET)
    }
}

// A nullable field.
impl<T: Clone> Change<T> for MofuField<T> {
    fn apply(self, current: &mut T) {
        if let Self::Value(value) = self {
            *current = value;
        }
    }

    fn hold(&mut self, value: &T) -> Result<(), &'static str> {
        *self = Self::Value(value.clone());
        Ok(())
    }
}

// A field that is optional and nullable.
impl<T: Clone> Change<MofuField<T>> for MofuField<T> {
    fn apply(self, current: &mut MofuField<T>) {
        if !self.is_missing() {
            *current = self;
        }
    }

    fn hold(&mut self, value: &MofuField<T>) -> Result<(), &'static str> {
        self.clone_from(value);
        value.supplied().map(|_| ()).ok_or(UNSET)
    }
}

/// A generated patch.
pub trait Patch: Default {
    type Target: Object + Model;

    fn apply(self, current: &mut Self::Target);

    /// Hold the new value of one field, or say why this patch cannot.
    fn hold(&mut self, field: &str, value: &Self::Target) -> Result<(), &'static str>;
}

pub fn apply<P: Patch>(patch: P, mut current: P::Target) -> Result<P::Target, MofuValidationError> {
    patch.apply(&mut current);
    MofuValidationError::from_issues(collect(&current))?;
    Ok(current)
}

pub fn diff<P: Patch>(before: &P::Target, after: &P::Target) -> Result<P, MofuValidationError> {
    MofuValidationError::from_issues(collect(before))?;
    MofuValidationError::from_issues(collect(after))?;
    let mut patch = P::default();
    let mut issues = Vec::new();
    for field in changed_fields(after, before) {
        if let Err(code) = patch.hold(field, after) {
            issues.push(MofuIssue::new(code).at(field));
        }
    }
    MofuValidationError::from_issues(issues)?;
    Ok(patch)
}
