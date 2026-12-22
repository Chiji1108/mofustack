/// UTC seconds since 1970 and a nonnegative fractional part, including before the epoch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct MofuInstant {
    seconds: i64,
    nanoseconds: u32,
}

impl MofuInstant {
    pub fn new(seconds: i64, nanoseconds: u32) -> Result<Self, MofuValidationError> {
        if !(-62_135_596_800..=253_402_300_799).contains(&seconds) || nanoseconds >= 1_000_000_000 {
            return Err(mofu_error("instant.range"));
        }
        Ok(Self {
            seconds,
            nanoseconds,
        })
    }

    pub fn from_epoch_milliseconds(value: i64) -> Result<Self, MofuValidationError> {
        Self::new(
            value.div_euclid(1_000),
            value.rem_euclid(1_000) as u32 * 1_000_000,
        )
    }

    /// None when milliseconds cannot represent this instant exactly.
    pub fn exact_epoch_milliseconds(self) -> Option<i64> {
        self.nanoseconds
            .is_multiple_of(1_000_000)
            .then(|| self.floor_epoch_milliseconds())
    }

    pub fn floor_epoch_milliseconds(self) -> i64 {
        self.seconds * 1_000 + i64::from(self.nanoseconds / 1_000_000)
    }

    pub fn seconds(self) -> i64 {
        self.seconds
    }

    pub fn nanoseconds(self) -> u32 {
        self.nanoseconds
    }

    fn first_day(year: i64) -> i64 {
        let n = year - 1;
        n * 365 + n / 4 - n / 100 + n / 400 - 719_162
    }

    fn days(year: i64, month: i64) -> i64 {
        match month {
            2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
            2 => 28,
            4 | 6 | 9 | 11 => 30,
            _ => 31,
        }
    }

    fn parse_parts(text: &str) -> Option<(i64, u32)> {
        let b = text.as_bytes();
        if !(20..=35).contains(&b.len())
            || b[4] != b'-'
            || b[7] != b'-'
            || b[10] != b'T'
            || b[13] != b':'
            || b[16] != b':'
        {
            return None;
        }
        let digits = |start: usize, len: usize| -> Option<i64> {
            let part = b.get(start..start + len)?;
            if !part.iter().all(u8::is_ascii_digit) {
                return None;
            }
            Some(part.iter().fold(0, |n, v| n * 10 + i64::from(v - b'0')))
        };
        let (y, month, day) = (digits(0, 4)?, digits(5, 2)?, digits(8, 2)?);
        let (h, m, s) = (digits(11, 2)?, digits(14, 2)?, digits(17, 2)?);
        if y == 0
            || !(1..=12).contains(&month)
            || !(1..=Self::days(y, month)).contains(&day)
            || h > 23
            || m > 59
            || s > 59
        {
            return None;
        }
        let mut at = 19;
        let mut nanos = 0;
        if b[at] == b'.' {
            at += 1;
            let size = b[at..].iter().take_while(|c| c.is_ascii_digit()).count();
            if !(1..=9).contains(&size) {
                return None;
            }
            nanos = digits(at, size)? as u32 * 10_u32.pow(9 - size as u32);
            at += size;
        }
        let offset = match &b[at..] {
            b"Z" => 0,
            [sign @ (b'+' | b'-'), _, _, b':', _, _] => {
                let (hour, minute) = (digits(at + 1, 2)?, digits(at + 4, 2)?);
                if hour > 23 || minute > 59 || &b[at..] == b"-00:00" {
                    return None;
                }
                (hour * 60 + minute) * if *sign == b'-' { -60 } else { 60 }
            }
            _ => return None,
        };
        let past: i64 = (1..month).map(|month| Self::days(y, month)).sum();
        let days = Self::first_day(y) + past + day - 1;
        Some((days * 86_400 + h * 3600 + m * 60 + s - offset, nanos))
    }
}

impl std::str::FromStr for MofuInstant {
    type Err = MofuValidationError;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        let (seconds, nanos) =
            Self::parse_parts(text).ok_or_else(|| mofu_error("instant.syntax"))?;
        Self::new(seconds, nanos)
    }
}

impl std::fmt::Display for MofuInstant {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let mut day = self.seconds.div_euclid(86_400);
        let clock = self.seconds.rem_euclid(86_400);
        let (mut y, mut upper) = (1, 10_000);
        while upper - y > 1 {
            let mid = (upper + y) / 2;
            if Self::first_day(mid) <= day {
                y = mid;
            } else {
                upper = mid;
            }
        }
        day -= Self::first_day(y);
        let mut month = 1;
        while day >= Self::days(y, month) {
            day -= Self::days(y, month);
            month += 1;
        }
        write!(
            out,
            "{y:04}-{month:02}-{:02}T{:02}:{:02}:{:02}.{:09}Z",
            day + 1,
            clock / 3600,
            clock / 60 % 60,
            clock % 60,
            self.nanoseconds
        )
    }
}

// @if json
impl Serialize for MofuInstant {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for MofuInstant {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        String::deserialize(d)?
            .parse()
            .map_err(serde::de::Error::custom)
    }
}
// @end
