use super::emoji_data::{ROOT, TABLE};
#[cfg(feature = "json")]
use super::json::Input;
use super::key::Key;
use super::rule::Rule;
use crate::MofuIssue;

/// One emoji from the Unicode table.
pub struct Emoji {
    allow_unqualified: bool,
}

pub const fn emoji() -> Emoji {
    Emoji {
        allow_unqualified: false,
    }
}

impl Emoji {
    /// Also accept an emoji without its variation selector, such as `❤` for `❤️`.
    pub const fn allow_unqualified(mut self) -> Self {
        self.allow_unqualified = true;
        self
    }

    fn violation(&self, text: &str) -> Option<MofuIssue> {
        let accepted = matches(text, self.allow_unqualified);
        (!accepted).then(|| MofuIssue::new("format.emoji"))
    }
}

/// Walk the recognizer in the table. scripts/emoji.mjs describes its layout.
fn matches(text: &str, allow_unqualified: bool) -> bool {
    let byte = |i: usize| usize::from(TABLE[i]);
    let word = |i| byte(i) * 256 + byte(i + 1);
    let mut state = ROOT;
    for scalar in text.chars() {
        let n = scalar as usize;
        let mut low = word(2 * state) >> 2;
        let mut high = word(2 * state + 2) >> 2;
        let mut next = None;
        while low < high {
            let mid = (low + high) / 2;
            let i = (ROOT + 2) * 2 + mid * 5;
            let start = word(i) * 256 + byte(i + 2);
            let edge = word(i + 3);
            if n < start {
                high = mid;
            } else if n > start + (edge >> 9) {
                low = mid + 1;
            } else {
                next = Some(edge & 511);
                break;
            }
        }
        let Some(found) = next else {
            return false;
        };
        state = found;
    }
    let status = word(2 * state) & 3;
    status == 1 || (status == 2 && allow_unqualified)
}

impl Rule for Emoji {
    type Value = str;

    fn check(&self, value: &str, issues: &mut Vec<MofuIssue>) {
        issues.extend(self.violation(value));
    }

    fn key<'a>(&self, value: &'a str) -> Key<'a> {
        Key::Bytes(value.as_bytes())
    }

    #[cfg(feature = "json")]
    fn read(&self, input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<String> {
        input.checked_text(|text| self.violation(text), issues)
    }
}
