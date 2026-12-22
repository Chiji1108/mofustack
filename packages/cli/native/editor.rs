pub trait MofuDraft: Clone + PartialEq + From<Self::Model> {
    type Model: Clone;

    fn into_model(self) -> Result<Self::Model, MofuValidationError>;
    fn changes(value: &Self::Model, saved: &Self::Model) -> Vec<&'static str>;
}

/// Own both the last accepted value and a draft which may temporarily be invalid.
#[derive(Debug, Clone)]
pub struct MofuEditor<D: MofuDraft> {
    saved: D::Model,
    initial: D,
    pub draft: D,
}

impl<D: MofuDraft> MofuEditor<D> {
    fn new(saved: D::Model) -> Self {
        let initial = D::from(saved.clone());
        Self {
            saved,
            draft: initial.clone(),
            initial,
        }
    }

    pub fn saved(&self) -> &D::Model {
        &self.saved
    }

    pub fn is_dirty(&self) -> bool {
        self.draft != self.initial
    }

    pub fn changed_fields(&self) -> Result<Vec<&'static str>, MofuValidationError> {
        Ok(D::changes(&self.draft.clone().into_model()?, &self.saved))
    }

    pub fn reset(&mut self) {
        self.draft.clone_from(&self.initial);
    }

    pub fn commit(&mut self) -> Result<&D::Model, MofuValidationError> {
        self.commit_with(|_| Vec::new())
    }

    pub fn commit_with(
        &mut self,
        extra: impl FnOnce(&D::Model) -> Vec<MofuIssue>,
    ) -> Result<&D::Model, MofuValidationError> {
        let value = self.draft.clone().into_model()?;
        MofuValidationError::from_issues(extra(&value))?;
        *self = Self::new(value);
        Ok(&self.saved)
    }
}
