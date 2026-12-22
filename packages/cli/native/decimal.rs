/// Fixed decimal with P total and S fractional digits, backed by an exact coefficient.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MofuDecimal<const P: usize, const S: usize>(MofuBigInteger);

fn mofu_decimal_error(code: &'static str, limit: usize) -> MofuValidationError {
    MofuValidationError {
        issues: vec![MofuIssue {
            limit: Some(limit as f64),
            ..MofuIssue::new(code)
        }],
    }
}

/// Discard fractional digits only when an explicit mode is supplied.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuRounding {
    HalfEven,
    HalfAway,
    Truncate,
}

impl<const P: usize, const S: usize> MofuDecimal<P, S> {
    fn check_scale() -> Result<(), MofuValidationError> {
        if P == 0 || P > 1000 || S > P {
            return Err(mofu_error("decimal.syntax"));
        }
        Ok(())
    }

    pub fn unscaled(&self) -> &MofuBigInteger {
        &self.0
    }

    pub fn from_unscaled(n: MofuBigInteger) -> Result<Self, MofuValidationError> {
        Self::check_scale()?;
        if n.as_str().trim_start_matches('-').len() > P {
            return Err(mofu_decimal_error("decimal.precision", P - S));
        }
        Ok(Self(n))
    }
}

impl<const P: usize, const S: usize> std::str::FromStr for MofuDecimal<P, S> {
    type Err = MofuValidationError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Self::read(s, None)
    }
}

impl<const P: usize, const S: usize> MofuDecimal<P, S> {
    pub fn rounded(s: &str, mode: MofuRounding) -> Result<Self, MofuValidationError> {
        Self::read(s, Some(mode))
    }

    fn read(s: &str, mode: Option<MofuRounding>) -> Result<Self, MofuValidationError> {
        Self::check_scale()?;
        let digits = s.strip_prefix('-').unwrap_or(s);
        let (whole, fraction) = match digits.split_once('.') {
            Some((_, "")) => return Err(mofu_error("decimal.syntax")),
            Some(parts) => parts,
            None => (digits, ""),
        };
        if whole.is_empty()
            || !whole
                .bytes()
                .chain(fraction.bytes())
                .all(|b| b.is_ascii_digit())
        {
            return Err(mofu_error("decimal.syntax"));
        }
        let whole = whole.trim_start_matches('0');
        let fraction = fraction.trim_end_matches('0');
        if whole.len() > P - S {
            return Err(mofu_decimal_error("decimal.precision", P - S));
        }
        if fraction.len() > S && mode.is_none() {
            return Err(mofu_decimal_error("decimal.scale", S));
        }
        let mut coefficient = Vec::with_capacity(whole.len() + S + 2);
        coefficient.extend_from_slice(whole.as_bytes());
        coefficient.extend(fraction.bytes().take(S));
        coefficient.resize(whole.len() + S, b'0');

        if let (Some(rounding), Some(&first)) = (mode, fraction.as_bytes().get(S)) {
            let odd = coefficient.last().is_some_and(|n| n % 2 != 0);
            let up_on_tie = rounding == MofuRounding::HalfAway || odd;
            // The fraction has no trailing zeros. A nonempty tail after 5 is above a tie.
            if rounding != MofuRounding::Truncate
                && (first > b'5' || first == b'5' && (up_on_tie || fraction.len() > S + 1))
            {
                let mut carry = true;
                for digit in coefficient.iter_mut().rev() {
                    if *digit != b'9' {
                        *digit += 1;
                        carry = false;
                        break;
                    }
                    *digit = b'0';
                }
                if carry {
                    if coefficient.len() == P {
                        return Err(mofu_decimal_error("decimal.precision", P - S));
                    }
                    coefficient.insert(0, b'1');
                }
            }
        }
        let Some(start) = coefficient.iter().position(|n| *n != b'0') else {
            return Ok(Self(MofuBigInteger(String::from("0"))));
        };
        coefficient.drain(..start);
        if s.starts_with('-') {
            coefficient.insert(0, b'-');
        }
        let text = String::from_utf8(coefficient).map_err(|_| mofu_error("decimal.syntax"))?;
        Ok(Self(MofuBigInteger(text)))
    }
}

impl<const P: usize, const S: usize> std::fmt::Display for MofuDecimal<P, S> {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let text = self.0.as_str();
        if S == 0 {
            return out.write_str(text);
        }
        let digits = if let Some(digits) = text.strip_prefix('-') {
            out.write_str("-")?;
            digits
        } else {
            text
        };
        if digits.len() <= S {
            write!(out, "0.{digits:0>S$}")
        } else {
            let (whole, fraction) = digits.split_at(digits.len() - S);
            write!(out, "{whole}.{fraction}")
        }
    }
}

// @if json
impl<const P: usize, const S: usize> Serialize for MofuDecimal<P, S> {
    fn serialize<A: serde::Serializer>(&self, s: A) -> Result<A::Ok, A::Error> {
        s.collect_str(self)
    }
}

impl<'de, const P: usize, const S: usize> Deserialize<'de> for MofuDecimal<P, S> {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        String::deserialize(d)?
            .parse()
            .map_err(serde::de::Error::custom)
    }
}
// @end

// @if decimalBounds
fn mofu_decimal_bounds(
    value: &str,
    min: Option<(&str, &'static str)>,
    max: Option<(&str, &'static str)>,
) -> Option<MofuIssue> {
    if let Some((bound, literal)) = min
        && mofu_compare_digits(value, bound).is_lt()
    {
        return Some(MofuIssue {
            exact_limit: Some(literal),
            ..MofuIssue::new("decimal.minimum")
        });
    }
    if let Some((bound, literal)) = max
        && mofu_compare_digits(value, bound).is_gt()
    {
        return Some(MofuIssue {
            exact_limit: Some(literal),
            ..MofuIssue::new("decimal.maximum")
        });
    }
    None
}
// @end
