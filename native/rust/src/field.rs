/// A key that can be omitted, set to null or set to a value. Other fields use `Option`.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum MofuField<T> {
    /// The key is absent. In a patch, the saved value stays.
    #[default]
    Missing,
    /// The key is present. `Value(None)` is an explicit null.
    Value(T),
}

impl<T> MofuField<T> {
    /// Whether the key is absent.
    pub fn is_missing(&self) -> bool {
        matches!(self, Self::Missing)
    }

    /// The value of a key that is present.
    pub fn supplied(&self) -> Option<&T> {
        match self {
            Self::Missing => None,
            Self::Value(value) => Some(value),
        }
    }
}

// serde has no notion of an absent key. A container skips the entry, and a lone field becomes null.
#[cfg(feature = "json")]
impl<T: serde_core::Serialize> serde_core::Serialize for MofuField<T> {
    fn serialize<S: serde_core::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        self.supplied().serialize(out)
    }
}
