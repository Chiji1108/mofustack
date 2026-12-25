use crate::{MofuBigInteger, MofuIssue, MofuValidationError};

/// A decimal with `P` digits in total, `S` of them after the point. It never passes through a float.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MofuDecimal<const P: usize, const S: usize>(MofuBigInteger);

/// How to drop digits that a decimal has no room for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MofuRounding {
    /// To the nearest value, and ties to the even digit.
    HalfEven,
    /// To the nearest value, and ties away from zero.
    HalfAway,
    /// Toward zero.
    Truncate,
}

impl<const P: usize, const S: usize> MofuDecimal<P, S> {
    const WHOLE: usize = {
        assert!(
            P >= 1 && P <= 1000 && S <= P,
            "Use precision 1 to 1000 and scale 0 to precision."
        );
        P - S
    };

    /// The value multiplied by ten to the power of `S`.
    pub fn unscaled(&self) -> &MofuBigInteger {
        &self.0
    }

    /// The inverse of [`unscaled`](Self::unscaled).
    pub fn from_unscaled(value: MofuBigInteger) -> Result<Self, MofuValidationError> {
        if value.as_str().trim_start_matches('-').len() > Self::WHOLE + S {
            return Err(Self::too_large().into());
        }
        Ok(Self(value))
    }

    /// Read a decimal and round any digits after the first `S`.
    pub fn rounded(text: &str, mode: MofuRounding) -> Result<Self, MofuValidationError> {
        Ok(Self::read(text, Some(mode))?)
    }

    fn too_large() -> MofuIssue {
        MofuIssue::limited("decimal.precision", Self::WHOLE as f64)
    }

    pub(crate) fn read(text: &str, mode: Option<MofuRounding>) -> Result<Self, MofuIssue> {
        let syntax = || MofuIssue::new("decimal.syntax");
        let digits = text.strip_prefix('-').unwrap_or(text);
        let (whole, fraction) = match digits.split_once('.') {
            Some((_, "")) => return Err(syntax()),
            Some(parts) => parts,
            None => (digits, ""),
        };
        let mut all = whole.bytes().chain(fraction.bytes());
        if whole.is_empty() || !all.all(|b| b.is_ascii_digit()) {
            return Err(syntax());
        }
        let whole = whole.trim_start_matches('0');
        let fraction = fraction.trim_end_matches('0');
        if whole.len() > Self::WHOLE {
            return Err(Self::too_large());
        }
        if fraction.len() > S && mode.is_none() {
            return Err(MofuIssue::limited("decimal.scale", S as f64));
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
                        return Err(Self::too_large());
                    }
                    coefficient.insert(0, b'1');
                }
            }
        }
        let Some(start) = coefficient.iter().position(|n| *n != b'0') else {
            return Ok(Self(MofuBigInteger("0".to_owned())));
        };
        coefficient.drain(..start);
        if text.starts_with('-') {
            coefficient.insert(0, b'-');
        }
        let coefficient = String::from_utf8(coefficient).map_err(|_| syntax())?;
        Ok(Self(MofuBigInteger(coefficient)))
    }
}

impl<const P: usize, const S: usize> std::str::FromStr for MofuDecimal<P, S> {
    type Err = MofuValidationError;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        Ok(Self::read(text, None)?)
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
