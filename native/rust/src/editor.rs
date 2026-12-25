use crate::codegen::{Collector, Object, changed_fields, convert};
use crate::{MofuIssue, MofuValidationError};

/// A generated form. It copies a model and keeps numbers and instants as the text in their inputs.
pub trait MofuDraft: Clone + PartialEq + From<Self::Model> {
    /// The model that this form edits.
    type Model: Object;

    #[doc(hidden)]
    fn collect(&self, fields: &mut Collector<'_>);

    #[doc(hidden)]
    fn convert(self) -> Result<Self::Model, MofuValidationError>;
}

/// The last accepted value together with a draft that may be invalid for now.
#[derive(Debug, Clone)]
pub struct MofuEditor<D: MofuDraft> {
    saved: D::Model,
    initial: D,
    /// The values that inputs read and write.
    pub draft: D,
}

impl<D: MofuDraft> MofuEditor<D> {
    /// Start editing a copy of `saved`.
    pub fn new(saved: D::Model) -> Self {
        let initial = D::from(saved.clone());
        Self {
            saved,
            draft: initial.clone(),
            initial,
        }
    }

    /// The last accepted value.
    pub fn saved(&self) -> &D::Model {
        &self.saved
    }

    /// Whether any input differs from when editing began.
    pub fn is_dirty(&self) -> bool {
        self.draft != self.initial
    }

    /// The fields whose meaning changed. Fails while the draft is invalid.
    pub fn changed_fields(&self) -> Result<Vec<&'static str>, MofuValidationError> {
        Ok(changed_fields(&convert(self.draft.clone())?, &self.saved))
    }

    /// Throw the draft away.
    pub fn reset(&mut self) {
        self.draft.clone_from(&self.initial);
    }

    /// Accept the draft as the new saved value. An invalid draft stays as it is.
    pub fn commit(&mut self) -> Result<&D::Model, MofuValidationError> {
        self.commit_with(|_| Vec::new())
    }

    /// Accept the draft if it also passes checks of your own.
    pub fn commit_with(
        &mut self,
        extra: impl FnOnce(&D::Model) -> Vec<MofuIssue>,
    ) -> Result<&D::Model, MofuValidationError> {
        let value = convert(self.draft.clone())?;
        MofuValidationError::from_issues(extra(&value))?;
        *self = Self::new(value);
        Ok(&self.saved)
    }
}
