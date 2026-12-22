// Exact values

// @if digits
#[allow(dead_code)]
fn mofu_integer_literal(text: &str) -> bool {
    let digits = text.strip_prefix('-').unwrap_or(text);
    text == "0"
        || (!digits.is_empty()
            && !digits.starts_with('0')
            && digits.bytes().all(|b| b.is_ascii_digit()))
}

// @end
// @if json
impl MofuInput<'_> {
    #[allow(dead_code)]
    fn exact<T: std::str::FromStr<Err = MofuValidationError>>(
        mut self,
        check: fn(&T) -> Option<MofuIssue>,
    ) -> Option<T> {
        let Some(Value::String(s)) = self.raw else {
            return self.mismatch("type.text");
        };
        match s.parse::<T>() {
            Err(errors) => {
                for issue in errors.issues {
                    self.report(issue);
                }
                None
            }
            Ok(value) => {
                if let Some(issue) = check(&value) {
                    self.report(issue);
                    return None;
                }
                Some(value)
            }
        }
    }
}
// @end
