/// Canonical arbitrary-precision integer with numeric ordering.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct MofuBigInteger(String);

impl MofuBigInteger {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn mofu_compare_digits(a: &str, b: &str) -> std::cmp::Ordering {
    match (a.starts_with('-'), b.starts_with('-')) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        (true, true) => b.len().cmp(&a.len()).then_with(|| b.cmp(a)),
        (false, false) => a.len().cmp(&b.len()).then_with(|| a.cmp(b)),
    }
}

impl Ord for MofuBigInteger {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        mofu_compare_digits(self.as_str(), other.as_str())
    }
}

impl PartialOrd for MofuBigInteger {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl std::str::FromStr for MofuBigInteger {
    type Err = MofuValidationError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        if !mofu_integer_literal(s) {
            return Err(mofu_error("integer.syntax"));
        }
        Ok(Self(s.to_owned()))
    }
}

impl std::fmt::Display for MofuBigInteger {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        out.write_str(self.as_str())
    }
}

// @if json
impl Serialize for MofuBigInteger {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for MofuBigInteger {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        String::deserialize(d)?
            .parse()
            .map_err(serde::de::Error::custom)
    }
}
// @end
