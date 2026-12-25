/// Explicit cleanup for text that people type. Validation never changes a value.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuText {
    /// Remove leading and trailing Unicode whitespace.
    Trim,
    /// Lowercase A to Z only.
    AsciiLower,
    /// Uppercase a to z only.
    AsciiUpper,
}

impl MofuText {
    fn white(c: char) -> bool {
        matches!(
            c as u32,
            9..=13 | 32 | 133 | 160 | 5760 | 8192..=8202 | 8232 | 8233 | 8239 | 8287 | 12288
        )
    }

    pub(crate) fn is_trimmed(text: &str) -> bool {
        !text.starts_with(Self::white) && !text.ends_with(Self::white)
    }

    /// Apply the steps in order.
    pub fn normalize(text: &str, steps: &[Self]) -> String {
        let mut result = text.to_owned();
        for step in steps {
            match step {
                Self::Trim => result = result.trim_matches(Self::white).to_owned(),
                Self::AsciiLower => result.make_ascii_lowercase(),
                Self::AsciiUpper => result.make_ascii_uppercase(),
            }
        }
        result
    }
}
