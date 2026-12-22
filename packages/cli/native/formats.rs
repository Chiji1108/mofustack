fn mofu_format(code: &str, s: &str) -> bool {
    if !s.is_ascii() {
        return false;
    }
    // @if byteSlice
    let b = s.as_bytes();
    // @end
    match code {
        // @if date
        "format.date" => mofu_date(b),
        // @end
        // @if time
        "format.time" => mofu_time(b),
        // @end
        // @if dateTime
        "format.dateTime" => {
            matches!(b.len(), 20 | 24)
                && b[10] == b'T'
                && b.last() == Some(&b'Z')
                && mofu_date(&b[..10])
                && mofu_time(&b[11..19])
                && (b.len() == 20 || (b[19] == b'.' && b[20..23].iter().all(u8::is_ascii_digit)))
        }
        // @end
        // @if base64
        "format.base64" => {
            let digits = s.trim_end_matches('=');
            b.len().is_multiple_of(4)
                && digits
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/')
                && match b.len() - digits.len() {
                    0 => true,
                    1 => b"AEIMQUYcgkosw048".contains(&b[digits.len() - 1]),
                    2 => b"AQgw".contains(&b[digits.len() - 1]),
                    _ => false,
                }
        }
        // @end
        // @if ipv4
        "format.ipv4" => b.iter().all(|c| c.is_ascii_digit() || *c == b'.') && mofu_host(s, false),
        // @end
        // @if hostname
        "format.hostname" => b.iter().any(u8::is_ascii_alphabetic) && mofu_host(s, false),
        // @end
        // @if slug
        "format.slug" => {
            !s.is_empty()
                && !s.starts_with('-')
                && !s.ends_with('-')
                && !s.contains("--")
                && b.iter()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
        }
        // @end
        // @if ulid
        "format.ulid" => {
            b.len() == 26
                && (b'0'..=b'7').contains(&b[0])
                && b.iter().all(|c| {
                    c.is_ascii_alphanumeric() && !b"ILOU".contains(&c.to_ascii_uppercase())
                })
        }
        // @end
        // @if uuid
        "format.uuid" => {
            b.len() == 36
                && b.iter().enumerate().all(|(i, c)| {
                    if matches!(i, 8 | 13 | 18 | 23) {
                        *c == b'-'
                    } else {
                        c.is_ascii_hexdigit()
                    }
                })
        }
        // @end
        // @if email
        "format.email" => {
            let Some((local, domain)) = s.split_once('@') else {
                return false;
            };
            b.len() <= 254
                && (1..=64).contains(&local.len())
                && !local.starts_with('.')
                && !local.ends_with('.')
                && !local.contains("..")
                && local
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b".!#$%&'*+/=?^_`{|}~-".contains(&c))
                && mofu_host(domain, true)
        }
        // @end
        // @if url
        "format.url" => mofu_url(s),
        // @end
        _ => false,
    }
}

// @if calendarDigits
fn mofu_digits(bytes: &[u8]) -> i32 {
    if bytes.iter().all(u8::is_ascii_digit) {
        bytes.iter().fold(0, |n, b| n * 10 + i32::from(*b - b'0'))
    } else {
        -1
    }
}
// @end

// @if calendar
fn mofu_date(b: &[u8]) -> bool {
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let year = mofu_digits(&b[..4]);
    let month = mofu_digits(&b[5..7]);
    let day = mofu_digits(&b[8..]);
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    year > 0 && (1..=12).contains(&month) && (1..=days).contains(&day)
}
// @end

// @if clock
fn mofu_time(b: &[u8]) -> bool {
    matches!(b.len(), 5 | 8)
        && b[2] == b':'
        && (0..24).contains(&mofu_digits(&b[..2]))
        && (0..60).contains(&mofu_digits(&b[3..5]))
        && (b.len() == 5 || (b[5] == b':' && (0..60).contains(&mofu_digits(&b[6..]))))
}
// @end

// @if time
#[allow(dead_code)]
fn mofu_time_key(s: &str) -> (&str, &str) {
    (s.get(..5).unwrap_or(s), s.get(6..).unwrap_or("00"))
}
// @end

// @if dateTime
#[allow(dead_code)]
fn mofu_date_time_key(s: &str) -> (&str, &str) {
    (s.get(..19).unwrap_or(s), s.get(20..23).unwrap_or("000"))
}
// @end

// @if host
fn mofu_host(s: &str, mail: bool) -> bool {
    if !(1..=253).contains(&s.len()) || (mail && !s.contains('.')) {
        return false;
    }
    if s.bytes().all(|c| c.is_ascii_digit() || c == b'.') {
        return !mail
            && s.split('.').count() == 4
            && s.split('.').all(|part| {
                (part.len() == 1 || !part.starts_with('0')) && part.parse::<u8>().is_ok()
            });
    }
    s.split('.').all(|label| {
        (1..=63).contains(&label.len())
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
    })
}
// @end

// @if url
fn mofu_url(s: &str) -> bool {
    let Some((scheme, rest)) = s.split_once("://") else {
        return false;
    };
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return false;
    }
    if s.find('#') != s.rfind('#') {
        return false;
    }
    let b = s.as_bytes();
    for (i, c) in b.iter().enumerate() {
        if !c.is_ascii_alphanumeric() && !b"._~:/?#@!$&'()*+,;=%-".contains(c) {
            return false;
        }
        if *c == b'%'
            && !b
                .get(i + 1..i + 3)
                .is_some_and(|p| p.iter().all(u8::is_ascii_hexdigit))
        {
            return false;
        }
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    if let Some((domain, port)) = authority.split_once(':') {
        mofu_host(domain, false)
            && (1..=5).contains(&port.len())
            && port.bytes().all(|c| c.is_ascii_digit())
            && port.parse::<u16>().is_ok_and(|n| n > 0)
    } else {
        mofu_host(authority, false)
    }
}
// @end
