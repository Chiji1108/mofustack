pub struct MofuControl<T: ToOwned> {
    property: MofuProperty<T>,
    convert: fn(&str) -> Result<T, MofuValidationError>,
}

impl<T: ToOwned> MofuControl<T> {
    pub fn name(&self) -> &'static str {
        self.property.name
    }

    pub fn issue(&self, code: &'static str) -> MofuIssue {
        self.property.issue(code)
    }

    pub fn parse(&self, text: &str) -> Result<T, MofuValidationError> {
        let mut issues = Vec::new();
        self.read(text, &mut issues)
            .ok_or(MofuValidationError { issues })
    }

    pub fn validate(&self, text: &str) -> Result<(), MofuValidationError> {
        self.parse(text).map(|_| ())
    }

    pub fn issues_in<'a>(
        &self,
        issues: &'a [MofuIssue],
    ) -> impl Iterator<Item = &'a MofuIssue> + use<'a, T> {
        self.property.issues_in(issues)
    }

    fn read(&self, text: &str, issues: &mut Vec<MofuIssue>) -> Option<T> {
        match (self.convert)(text) {
            Ok(value) => {
                let start = issues.len();
                self.property.collect(&value, issues);
                (start == issues.len()).then_some(value)
            }
            Err(error) => {
                issues.extend(error.issues.into_iter().map(|issue| issue.at(self.name())));
                None
            }
        }
    }
}

#[allow(dead_code)]
fn mofu_optional<T>(
    text: &str,
    convert: fn(&str) -> Result<T, MofuValidationError>,
) -> Result<Option<T>, MofuValidationError> {
    if text.is_empty() {
        Ok(None)
    } else {
        convert(text).map(Some)
    }
}

#[allow(dead_code)]
fn mofu_integer_text(s: &str) -> Result<i64, MofuValidationError> {
    if s.is_empty() {
        return Err(mofu_error("required"));
    }
    let digits = s.strip_prefix('-').unwrap_or(s);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(mofu_error("type.integer"));
    }
    s.parse().map_err(|_| mofu_error("integer.unsafe"))
}

#[allow(dead_code)]
fn mofu_number_text(s: &str) -> Result<f64, MofuValidationError> {
    if s.is_empty() {
        return Err(mofu_error("required"));
    }
    let digits = s.strip_prefix('-').unwrap_or(s);
    let whole = digits.split(['e', 'E']).next().unwrap_or_default();
    if !whole.starts_with(|c: char| c.is_ascii_digit()) || whole.ends_with('.') {
        return Err(mofu_error("type.number"));
    }
    let value: f64 = s.parse().map_err(|_| mofu_error("type.number"))?;
    Ok(if value == 0.0 { 0.0 } else { value })
}

// @if wide
#[allow(dead_code)]
fn mofu_wide_text<T: std::str::FromStr>(
    s: &str,
    range: &'static str,
) -> Result<T, MofuValidationError> {
    if s.is_empty() {
        return Err(mofu_error("required"));
    }
    let digits = s.strip_prefix('-').unwrap_or(s);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(mofu_error("integer.syntax"));
    }
    let digits = digits.trim_start_matches('0');
    let text = if digits.is_empty() {
        "0"
    } else if s.starts_with('-') {
        &format!("-{digits}")
    } else {
        digits
    };
    text.parse().map_err(|_| mofu_error(range))
}
// @end

// @if parsedText
#[allow(dead_code)]
fn mofu_parsed_text<T: std::str::FromStr<Err = MofuValidationError>>(
    s: &str,
) -> Result<T, MofuValidationError> {
    if s.is_empty() {
        return Err(mofu_error("required"));
    }
    s.parse()
}
// @end
