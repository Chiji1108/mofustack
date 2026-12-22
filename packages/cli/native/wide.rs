#[allow(dead_code)]
fn mofu_wide<T: Ord>(
    value: T,
    min: Option<(T, &'static str)>,
    max: Option<(T, &'static str)>,
) -> Option<MofuIssue> {
    if let Some((bound, literal)) = min
        && value < bound
    {
        return Some(mofu_exact_limit("wide.minimum", literal));
    }
    if let Some((bound, literal)) = max
        && value > bound
    {
        return Some(mofu_exact_limit("wide.maximum", literal));
    }
    None
}

fn mofu_exact_limit(code: &'static str, literal: &'static str) -> MofuIssue {
    MofuIssue {
        exact_limit: Some(literal),
        ..MofuIssue::new(code)
    }
}

// @if big
fn mofu_big_bounds(
    value: &MofuBigInteger,
    min: Option<&'static str>,
    max: Option<&'static str>,
) -> Option<MofuIssue> {
    if let Some(min) = min
        && mofu_compare_digits(value.as_str(), min).is_lt()
    {
        return Some(mofu_exact_limit("wide.minimum", min));
    }
    if let Some(max) = max
        && mofu_compare_digits(value.as_str(), max).is_gt()
    {
        return Some(mofu_exact_limit("wide.maximum", max));
    }
    None
}

// @end
// @if json
impl MofuInput<'_> {
    #[allow(dead_code)]
    fn wide<T: std::str::FromStr + Copy>(
        mut self,
        range: &'static str,
        check: fn(T) -> Option<MofuIssue>,
    ) -> Option<T> {
        let Some(Value::String(text)) = self.raw else {
            return self.mismatch("type.text");
        };
        if !mofu_integer_literal(text) {
            return self.mismatch("integer.syntax");
        }
        let Ok(n) = text.parse::<T>() else {
            return self.mismatch(range);
        };
        if let Some(issue) = check(n) {
            self.report(issue);
            return None;
        }
        Some(n)
    }
}
// @end
