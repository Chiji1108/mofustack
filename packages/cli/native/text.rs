/// Explicit input cleanup. Validation never calls normalize.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuText {
    Trim,
    AsciiLower,
    AsciiUpper,
}

impl MofuText {
    fn white(c: char) -> bool {
        matches!(
            c as u32,
            9..=13 | 32 | 133 | 160 | 5760 | 8192..=8202 | 8232 | 8233 | 8239 | 8287 | 12288
        )
    }

    #[allow(dead_code)]
    fn is_trimmed(text: &str) -> bool {
        !text.starts_with(Self::white) && !text.ends_with(Self::white)
    }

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
