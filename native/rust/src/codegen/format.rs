use super::key::Key;

/// A text format. Each one names its own check, so unused formats stay out of the binary.
#[derive(Clone, Copy)]
pub struct Format {
    pub(crate) code: &'static str,
    check: fn(&str) -> bool,
    spelling: Spelling,
}

/// The spellings that a format treats as the same value.
#[derive(Clone, Copy)]
enum Spelling {
    Exact,
    /// Any ASCII case. Identifiers store lowercase.
    Lower,
    /// Any ASCII case. Identifiers store uppercase.
    Upper,
    /// `09:00` equals `09:00:00`.
    Time,
    /// `10:05:00Z` equals `10:05:00.000Z`.
    DateTime,
}

const fn format(code: &'static str, check: fn(&str) -> bool, spelling: Spelling) -> Format {
    Format {
        code,
        check,
        spelling,
    }
}

impl Format {
    pub const EMAIL: Self = format("format.email", is_email, Spelling::Exact);
    pub const URL: Self = format("format.url", is_url, Spelling::Exact);
    pub const UUID: Self = format("format.uuid", is_uuid, Spelling::Lower);
    pub const DATE: Self = format("format.date", is_date, Spelling::Exact);
    pub const TIME: Self = format("format.time", is_time, Spelling::Time);
    pub const DATE_TIME: Self = format("format.dateTime", is_date_time, Spelling::DateTime);
    pub const IPV4: Self = format("format.ipv4", is_ipv4, Spelling::Exact);
    pub const HOSTNAME: Self = format("format.hostname", is_hostname, Spelling::Lower);
    pub const SLUG: Self = format("format.slug", is_slug, Spelling::Exact);
    pub const ULID: Self = format("format.ulid", is_ulid, Spelling::Upper);
    pub const BASE64: Self = format("format.base64", is_base64, Spelling::Exact);

    pub(crate) fn accepts(&self, text: &str) -> bool {
        text.is_ascii() && (self.check)(text)
    }

    pub(crate) fn canonical(&self, mut text: String) -> String {
        match self.spelling {
            Spelling::Lower => text.make_ascii_lowercase(),
            Spelling::Upper => text.make_ascii_uppercase(),
            _ => {}
        }
        text
    }

    pub(crate) fn key<'a>(&self, text: &'a str) -> Key<'a> {
        let part = |range: std::ops::Range<usize>| text.get(range);
        match self.spelling {
            Spelling::Exact => Key::Bytes(text.as_bytes()),
            Spelling::Lower | Spelling::Upper => Key::Folded(text),
            Spelling::Time => Key::Parts(part(0..5).unwrap_or(text), part(6..8).unwrap_or("00")),
            Spelling::DateTime => {
                Key::Parts(part(0..19).unwrap_or(text), part(20..23).unwrap_or("000"))
            }
        }
    }
}

fn is_uuid(text: &str) -> bool {
    text.len() == 36
        && text.bytes().enumerate().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == b'-',
            _ => c.is_ascii_hexdigit(),
        })
}

fn is_ulid(text: &str) -> bool {
    let allowed = |c: u8| c.is_ascii_alphanumeric() && !b"ILOU".contains(&c.to_ascii_uppercase());
    text.len() == 26
        && text.starts_with(|c: char| matches!(c, '0'..='7'))
        && text.bytes().all(allowed)
}

fn is_slug(text: &str) -> bool {
    let allowed = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit();
    text.split('-')
        .all(|word| !word.is_empty() && word.bytes().all(allowed))
}

fn is_base64(text: &str) -> bool {
    let digits = text.trim_end_matches('=');
    let allowed = |c: u8| c.is_ascii_alphanumeric() || c == b'+' || c == b'/';
    // The last digit must not carry bits that padding would drop.
    let last = |allowed: &str| digits.ends_with(|c: char| allowed.contains(c));
    text.len().is_multiple_of(4)
        && digits.bytes().all(allowed)
        && match text.len() - digits.len() {
            0 => true,
            1 => last("AEIMQUYcgkosw048"),
            2 => last("AQgw"),
            _ => false,
        }
}

/// The number that ASCII digits spell, or -1.
fn number(digits: &[u8]) -> i32 {
    if digits.iter().all(u8::is_ascii_digit) {
        digits.iter().fold(0, |n, b| n * 10 + i32::from(*b - b'0'))
    } else {
        -1
    }
}

fn is_date(text: &str) -> bool {
    let b = text.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let (year, month, day) = (number(&b[..4]), number(&b[5..7]), number(&b[8..]));
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    year > 0 && (1..=12).contains(&month) && (1..=days).contains(&day)
}

fn is_time(text: &str) -> bool {
    let b = text.as_bytes();
    matches!(b.len(), 5 | 8)
        && b[2] == b':'
        && (0..24).contains(&number(&b[..2]))
        && (0..60).contains(&number(&b[3..5]))
        && (b.len() == 5 || (b[5] == b':' && (0..60).contains(&number(&b[6..]))))
}

fn is_date_time(text: &str) -> bool {
    let Some((date, clock)) = text.strip_suffix('Z').and_then(|t| t.split_once('T')) else {
        return false;
    };
    let (time, fraction) = clock.split_once('.').unwrap_or((clock, "000"));
    let digits = fraction.len() == 3 && fraction.bytes().all(|c| c.is_ascii_digit());
    is_date(date) && time.len() == 8 && is_time(time) && digits
}

fn is_ipv4(text: &str) -> bool {
    let part = |part: &str| {
        let digits = part.bytes().all(|c| c.is_ascii_digit());
        digits && (part.len() == 1 || !part.starts_with('0')) && part.parse::<u8>().is_ok()
    };
    text.split('.').count() == 4 && text.split('.').all(part)
}

/// A name of dot-separated labels, or an IPv4 address.
fn is_host(text: &str) -> bool {
    if text.bytes().all(|c| c.is_ascii_digit() || c == b'.') {
        return is_ipv4(text);
    }
    let allowed = |c: u8| c.is_ascii_alphanumeric() || c == b'-';
    text.len() <= 253
        && text.split('.').all(|label| {
            (1..=63).contains(&label.len())
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label.bytes().all(allowed)
        })
}

fn is_named_host(text: &str) -> bool {
    !text.bytes().all(|c| c.is_ascii_digit() || c == b'.') && is_host(text)
}

fn is_hostname(text: &str) -> bool {
    text.bytes().any(|c| c.is_ascii_alphabetic()) && is_host(text)
}

fn is_email(text: &str) -> bool {
    let Some((local, domain)) = text.split_once('@') else {
        return false;
    };
    let allowed = |c: u8| c.is_ascii_alphanumeric() || b"!#$%&'*+/=?^_`{|}~-".contains(&c);
    text.len() <= 254
        && local.len() <= 64
        && local
            .split('.')
            .all(|atom| !atom.is_empty() && atom.bytes().all(allowed))
        && domain.contains('.')
        && is_named_host(domain)
}

fn is_url(text: &str) -> bool {
    let Some((scheme, rest)) = text.split_once("://") else {
        return false;
    };
    let web = scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https");
    if !web || text.find('#') != text.rfind('#') {
        return false;
    }
    let bytes = text.as_bytes();
    let escaped = |i: usize| {
        let digits = bytes.get(i + 1..i + 3);
        digits.is_some_and(|pair| pair.iter().all(u8::is_ascii_hexdigit))
    };
    let allowed = bytes.iter().enumerate().all(|(i, c)| match c {
        b'%' => escaped(i),
        _ => c.is_ascii_alphanumeric() || b"._~:/?#@!$&'()*+,;=-".contains(c),
    });
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let (host, port) = match authority.split_once(':') {
        Some((host, port)) => (host, Some(port)),
        None => (authority, None),
    };
    let valid_port = |port: &str| {
        let digits = port.len() <= 5 && port.bytes().all(|c| c.is_ascii_digit());
        digits && port.parse::<u16>().is_ok_and(|n| n > 0)
    };
    allowed && is_host(host) && port.is_none_or(valid_port)
}
