struct MofuInput<'a> {
    raw: Option<&'a Value>,
    restoring: bool,
    // @if objects
    discriminator: Option<&'static str>,
    // @end
    path: Vec<MofuPathPart>,
    issues: &'a mut Vec<MofuIssue>,
}

fn mofu_decode<T>(
    value: &Value,
    read: fn(MofuInput<'_>) -> Option<T>,
    restoring: bool,
) -> Result<T, MofuValidationError> {
    let mut issues = Vec::new();
    let input = MofuInput {
        raw: Some(value),
        restoring,
        // @if objects
        discriminator: None,
        // @end
        path: Vec::new(),
        issues: &mut issues,
    };
    match read(input) {
        Some(value) if issues.is_empty() => Ok(value),
        _ => Err(MofuValidationError { issues }),
    }
}

// The outer Option tracks a failed read. Inner options represent the model.
#[allow(dead_code)]
impl<'a> MofuInput<'a> {
    fn defaulted<T>(
        self,
        fallback: impl FnOnce() -> T,
        read: impl FnOnce(Self) -> Option<T>,
    ) -> Option<T> {
        if self.raw.is_none() && !self.restoring {
            Some(fallback())
        } else {
            read(self)
        }
    }

    fn report(&mut self, mut issue: MofuIssue) {
        if !self.path.is_empty() {
            issue.path.splice(..0, self.path.iter().cloned());
        }
        self.issues.push(issue);
    }

    fn mismatch<T>(mut self, code: &'static str) -> Option<T> {
        let code = match self.raw {
            None => "required",
            Some(Value::Null) => "not_nullable",
            _ => code,
        };
        self.report(MofuIssue::new(code));
        None
    }

    fn unlisted<T>(mut self, code: &'static str, expected: &'static str) -> Option<T> {
        self.report(MofuIssue::new(code).expecting(expected));
        None
    }

    fn optional<T>(self, read: impl FnOnce(Self) -> Option<T>) -> Option<Option<T>> {
        if self.raw.is_none() {
            Some(None)
        } else {
            read(self).map(Some)
        }
    }

    fn nullable<T>(self, read: impl FnOnce(Self) -> Option<T>) -> Option<Option<T>> {
        if self.raw == Some(&Value::Null) {
            Some(None)
        } else {
            read(self).map(Some)
        }
    }

    fn presence<T>(self, read: impl FnOnce(Self) -> Option<T>) -> Option<MofuField<T>> {
        if self.raw.is_none() {
            Some(MofuField::Missing)
        } else {
            read(self).map(MofuField::Value)
        }
    }

    // @if objects
    fn object(self) -> Option<MofuObject<'a>> {
        let Some(Value::Object(fields)) = self.raw else {
            return self.mismatch("type.object");
        };
        Some(MofuObject {
            fields,
            parent: self,
        })
    }

    // @end
    fn text(mut self, check: fn(&str) -> Option<MofuIssue>) -> Option<String> {
        let Some(Value::String(s)) = self.raw else {
            return self.mismatch("type.text");
        };
        if let Some(issue) = check(s) {
            self.report(issue);
            return None;
        }
        Some(s.clone())
    }

    fn integer(mut self, check: fn(i64) -> Option<MofuIssue>) -> Option<i64> {
        let Some(n) = self.raw.and_then(Value::as_f64) else {
            return self.mismatch("type.integer");
        };
        if n.fract() != 0.0 {
            return self.mismatch("type.integer");
        }
        let value = n as i64;
        if let Some(issue) = check(value) {
            self.report(issue);
            return None;
        }
        Some(value)
    }

    fn number(mut self, check: fn(f64) -> Option<MofuIssue>) -> Option<f64> {
        let Some(n) = self.raw.and_then(Value::as_f64) else {
            return self.mismatch("type.number");
        };
        if let Some(issue) = check(n) {
            self.report(issue);
            return None;
        }
        Some(if n == 0.0 { 0.0 } else { n })
    }

    fn boolean(self) -> Option<bool> {
        match self.raw {
            Some(Value::Bool(value)) => Some(*value),
            _ => self.mismatch("type.boolean"),
        }
    }

    fn array<T>(
        mut self,
        size: fn(usize) -> Option<MofuIssue>,
        read: impl Fn(MofuInput<'_>) -> Option<T>,
    ) -> Option<Vec<T>> {
        let Some(Value::Array(values)) = self.raw else {
            return self.mismatch("type.array");
        };
        if let Some(issue) = size(values.len()) {
            self.report(issue);
        }
        let mut output = Vec::with_capacity(values.len());
        for (i, value) in values.iter().enumerate() {
            let mut path = self.path.clone();
            path.push(MofuPathPart::Index(i));
            if let Some(item) = read(MofuInput {
                raw: Some(value),
                restoring: self.restoring,
                // @if objects
                discriminator: None,
                // @end
                path,
                issues: self.issues,
            }) {
                output.push(item);
            }
        }
        Some(output)
    }
}

// @if objects
struct MofuObject<'a> {
    fields: &'a serde_json::Map<String, Value>,
    parent: MofuInput<'a>,
}

impl MofuObject<'_> {
    fn field(&mut self, key: &str) -> MofuInput<'_> {
        let mut path = self.parent.path.clone();
        path.push(MofuPathPart::Key(key.to_owned()));
        MofuInput {
            raw: self.fields.get(key),
            restoring: self.parent.restoring,
            discriminator: None,
            path,
            issues: self.parent.issues,
        }
    }

    #[allow(dead_code)]
    fn payload<T>(self, key: &'static str, read: fn(MofuInput<'_>) -> Option<T>) -> Option<T> {
        read(MofuInput {
            discriminator: Some(key),
            ..self.parent
        })
    }

    fn check_keys(&mut self, known: &[&str]) {
        let mut extra: Vec<_> = self
            .fields
            .keys()
            .filter(|k| {
                Some(k.as_str()) != self.parent.discriminator && !known.contains(&k.as_str())
            })
            .collect();
        extra.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
        for key in extra {
            self.field(key).report(MofuIssue::new("unknown_key"));
        }
    }
}
// @end
