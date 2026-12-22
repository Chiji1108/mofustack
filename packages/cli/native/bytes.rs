// @if json
const MOFU_BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn mofu_base64(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let n = (usize::from(chunk[0]) << 16)
            | (usize::from(chunk.get(1).copied().unwrap_or(0)) << 8)
            | usize::from(chunk.get(2).copied().unwrap_or(0));
        for i in 0..4 {
            out.push(if i <= chunk.len() {
                MOFU_BASE64[(n >> (18 - 6 * i)) & 63] as char
            } else {
                '='
            });
        }
    }
    out
}

fn mofu_read_base64(text: &str) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(4) {
        return None;
    }
    let digits = text.trim_end_matches('=');
    if text.len() - digits.len() > 2 {
        return None;
    }
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut bits = 0;
    let mut acc = 0_u16;
    for c in digits.bytes() {
        let digit = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        acc = (acc << 6) | u16::from(digit);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    (acc & ((1 << bits) - 1) == 0).then_some(out)
}

impl MofuInput<'_> {
    fn bytes(mut self, check: fn(&[u8]) -> Option<MofuIssue>) -> Option<Vec<u8>> {
        let Some(Value::String(text)) = self.raw else {
            return self.mismatch("type.text");
        };
        let Some(data) = mofu_read_base64(text) else {
            return self.mismatch("bytes.base64");
        };
        if let Some(issue) = check(&data) {
            self.report(issue);
            return None;
        }
        Some(data)
    }
}
// @end
