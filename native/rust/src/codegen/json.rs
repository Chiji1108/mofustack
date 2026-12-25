use super::key::{Op, Operand};
use super::model::{Cases, Kind, Model, Object, Variant, Visitor};
use crate::issue::nest;
use crate::{
    MofuBigInteger, MofuDecimal, MofuField, MofuInstant, MofuIssue, MofuPathPart, MofuProperty,
    MofuValidationError,
};
use serde_core::de::{Deserialize, Deserializer, Error as _};
use serde_core::ser::{Error as _, Serialize, SerializeMap, Serializer};
use serde_json::{Map, Value};
use std::str::FromStr;

/// One place in a JSON document. A missing key has no value.
#[derive(Clone, Copy)]
pub struct Input<'a> {
    pub(crate) raw: Option<&'a Value>,
    /// Saved data has to be complete, so defaults stay out of it.
    restoring: bool,
    /// The key that tells the cases of an enum apart.
    tag: Option<&'static str>,
}

impl<'a> Input<'a> {
    /// Look at a value inside this one.
    pub(crate) fn inside(self, raw: Option<&'a Value>) -> Self {
        Self {
            raw,
            tag: None,
            ..self
        }
    }

    pub(crate) fn is_null(self) -> bool {
        self.raw == Some(&Value::Null)
    }

    pub(crate) fn text(self) -> Option<&'a str> {
        self.raw.and_then(Value::as_str)
    }

    pub(crate) fn number(self) -> Option<f64> {
        self.raw.and_then(Value::as_f64)
    }

    pub(crate) fn boolean(self) -> Option<bool> {
        self.raw.and_then(Value::as_bool)
    }

    pub(crate) fn array(self, issues: &mut Vec<MofuIssue>) -> Option<&'a [Value]> {
        match self.raw {
            Some(Value::Array(values)) => Some(values),
            _ => self.mismatch("type.array", issues),
        }
    }

    fn object(self, issues: &mut Vec<MofuIssue>) -> Option<&'a Map<String, Value>> {
        match self.raw {
            Some(Value::Object(fields)) => Some(fields),
            _ => self.mismatch("type.object", issues),
        }
    }

    /// Report a value of the wrong kind. Missing and null have codes of their own.
    pub(crate) fn mismatch<T>(self, code: &'static str, issues: &mut Vec<MofuIssue>) -> Option<T> {
        issues.push(MofuIssue::new(match self.raw {
            None => "required",
            Some(Value::Null) => "not_nullable",
            Some(_) => code,
        }));
        None
    }

    pub(crate) fn checked_text(
        self,
        violation: impl FnOnce(&str) -> Option<MofuIssue>,
        issues: &mut Vec<MofuIssue>,
    ) -> Option<String> {
        let Some(text) = self.text() else {
            return self.mismatch("type.text", issues);
        };
        if let Some(issue) = violation(text) {
            issues.push(issue);
            return None;
        }
        Some(text.to_owned())
    }

    pub(crate) fn parsed<T>(self, issues: &mut Vec<MofuIssue>) -> Option<T>
    where
        T: FromStr<Err = MofuValidationError>,
    {
        let Some(text) = self.text() else {
            return self.mismatch("type.text", issues);
        };
        match text.parse() {
            Ok(value) => Some(value),
            Err(error) => {
                issues.extend(error.issues);
                None
            }
        }
    }
}

/// Reads the fields of one struct.
pub struct Reader<'a, 'b> {
    input: Input<'a>,
    fields: &'a Map<String, Value>,
    issues: &'b mut Vec<MofuIssue>,
    known: Vec<&'static str>,
    /// Broken comparisons come after everything about single fields.
    related: Vec<MofuIssue>,
}

impl Reader<'_, '_> {
    /// Read a field. `None` means that it broke a rule.
    pub fn read<T: ToOwned + ?Sized>(&mut self, property: &MofuProperty<T>) -> Option<T::Owned> {
        self.known.push(property.name);
        let input = self.input.inside(self.fields.get(property.name));
        let start = self.issues.len();
        let value = property.rule.read(input, self.issues);
        property.place(&mut self.issues[start..]);
        value
    }

    /// Read a field with a default. Saved data gets no defaults.
    pub fn read_or<T: ToOwned + ?Sized>(
        &mut self,
        property: &MofuProperty<T>,
        default: fn() -> T::Owned,
    ) -> Option<T::Owned> {
        if self.input.restoring || self.fields.contains_key(property.name) {
            self.read(property)
        } else {
            self.known.push(property.name);
            Some(default())
        }
    }

    /// Compare fields that were read successfully.
    pub fn compare(&mut self, left: Operand<'_>, op: Op, right: Operand<'_>) {
        self.related.extend(op.violation(left, right));
    }
}

/// Report the keys that the schema does not have, in the order of UTF-16 like the other platforms.
fn reject_unknown(
    fields: &Map<String, Value>,
    tag: Option<&'static str>,
    known: &[&'static str],
    issues: &mut Vec<MofuIssue>,
) {
    let expected = |key: &str| tag == Some(key) || known.contains(&key);
    let mut extra: Vec<_> = fields.keys().filter(|key| !expected(key)).collect();
    extra.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    issues.extend(
        extra
            .into_iter()
            .map(|key| MofuIssue::new("unknown_key").at(key)),
    );
}

pub(crate) fn read_object<M: Object>(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
    let fields = input.object(issues)?;
    let mut reader = Reader {
        input,
        fields,
        issues,
        known: Vec::new(),
        related: Vec::new(),
    };
    let value = M::read(&mut reader);
    let Reader {
        issues,
        known,
        related,
        ..
    } = reader;
    reject_unknown(fields, input.tag, &known, issues);
    issues.extend(related);
    value
}

/// The fields beside the tag of an enum.
pub struct Payload<'a, 'b> {
    input: Input<'a>,
    fields: &'a Map<String, Value>,
    tag: &'static str,
    issues: &'b mut Vec<MofuIssue>,
}

impl Payload<'_, '_> {
    pub fn object<M: Object>(self) -> Option<M> {
        let input = Input {
            tag: Some(self.tag),
            ..self.input
        };
        read_object(input, self.issues)
    }

    /// A case without fields.
    pub fn empty<M>(self, value: M) -> Option<M> {
        reject_unknown(self.fields, Some(self.tag), &[], self.issues);
        Some(value)
    }
}

pub(crate) fn read_variant<M: Variant>(input: Input<'_>, issues: &mut Vec<MofuIssue>) -> Option<M> {
    let fields = input.object(issues)?;
    let tag = input.inside(fields.get(M::TAG));
    let Some(case) = tag.text() else {
        let start = issues.len();
        tag.mismatch::<M>("type.text", issues);
        nest(&mut issues[start..], || {
            MofuPathPart::Key(M::TAG.to_owned())
        });
        return None;
    };
    if !M::CASES.contains(&case) {
        let issue = MofuIssue::new("variant.tag").expecting(M::CASES.join(", "));
        issues.push(issue.at(M::TAG));
        return None;
    }
    let payload = Payload {
        input,
        fields,
        tag: M::TAG,
        issues,
    };
    M::read(case, payload)
}

/// Read and check a whole document.
pub fn parse<M: Model>(value: &Value, restoring: bool) -> Result<M, MofuValidationError> {
    let input = Input {
        raw: Some(value),
        restoring,
        tag: None,
    };
    let mut issues = Vec::new();
    match M::Kind::read(input, &mut issues) {
        Some(value) if issues.is_empty() => Ok(value),
        _ => Err(MofuValidationError { issues }),
    }
}

pub fn deserialize<'de, M: Model, D: Deserializer<'de>>(input: D) -> Result<M, D::Error> {
    let value = Value::deserialize(input)?;
    parse(&value, false).map_err(D::Error::custom)
}

/// Check the whole value once, then write it. serde_json would turn NaN into null.
pub fn serialize<M: Model, S: Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
    MofuValidationError::from_issues(super::collect(value)).map_err(S::Error::custom)?;
    M::Kind::write(value, out)
}

/// How JSON carries integers and data.
#[derive(Debug, Clone, Copy)]
pub enum Style {
    Plain,
    /// Text for 64-bit integers, and Base64 for bytes.
    Text,
}

/// The JSON of any type that a field can hold.
pub trait Wire {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error>;
}

struct Written<'a, T: ?Sized>(&'a T, Style);

impl<T: Wire + ?Sized> Serialize for Written<'_, T> {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        self.0.write(self.1, out)
    }
}

impl<M: Model> Wire for M {
    fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
        M::Kind::write(self, out)
    }
}

macro_rules! plain {
    ($($type:ty => $method:ident),*) => { $(
        impl Wire for $type {
            fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
                out.$method(self)
            }
        }
    )* };
}

plain!(str => serialize_str, String => serialize_str, MofuBigInteger => collect_str, MofuInstant => collect_str);

impl<const P: usize, const S: usize> Wire for MofuDecimal<P, S> {
    fn write<W: Serializer>(&self, _: Style, out: W) -> Result<W::Ok, W::Error> {
        out.collect_str(self)
    }
}

impl Wire for bool {
    fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_bool(*self)
    }
}

impl Wire for f64 {
    fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_f64(*self)
    }
}

impl Wire for i64 {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        match style {
            Style::Plain => out.serialize_i64(*self),
            Style::Text => out.collect_str(self),
        }
    }
}

impl Wire for u64 {
    fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
        out.collect_str(self)
    }
}

impl Wire for [u8] {
    fn write<S: Serializer>(&self, _: Style, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_str(&write_base64(self))
    }
}

impl Wire for Vec<u8> {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        self.as_slice().write(style, out)
    }
}

impl<T: Wire> Wire for [T] {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        out.collect_seq(self.iter().map(|item| Written(item, style)))
    }
}

impl<T: Wire> Wire for Vec<T> {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        self.as_slice().write(style, out)
    }
}

impl<T: Wire> Wire for Option<T> {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        match self {
            Some(value) => out.serialize_some(&Written(value, style)),
            None => out.serialize_none(),
        }
    }
}

impl<T: Wire> Wire for MofuField<T> {
    fn write<S: Serializer>(&self, style: Style, out: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Value(value) => value.write(style, out),
            Self::Missing => out.serialize_none(),
        }
    }
}

/// Writes the fields of one struct into a map, up to the first error.
struct Writer<M: SerializeMap> {
    map: M,
    result: Result<(), M::Error>,
}

impl<M: SerializeMap> Visitor for Writer<M> {
    fn add<T: ToOwned + Wire + ?Sized>(&mut self, property: &MofuProperty<T>, value: &T, _: &T) {
        if self.result.is_ok() && !property.rule.absent(value) {
            let value = Written(value, property.rule.style());
            self.result = self.map.serialize_entry(property.name, &value);
        }
    }
}

struct Tagged<M: SerializeMap> {
    tag: &'static str,
    writer: Writer<M>,
}

impl<M: SerializeMap> Tagged<M> {
    fn begin(&mut self, name: &'static str) {
        self.writer.result = self.writer.map.serialize_entry(self.tag, name);
    }
}

impl<M: SerializeMap> Cases for Tagged<M> {
    fn object<O: Object>(&mut self, name: &'static str, value: &O, _: &O) {
        self.begin(name);
        value.visit(value, &mut self.writer);
    }

    fn empty(&mut self, name: &'static str) {
        self.begin(name);
    }
}

impl<M: SerializeMap> Writer<M> {
    fn end(self) -> Result<M::Ok, M::Error> {
        self.result?;
        self.map.end()
    }
}

pub(crate) fn write_object<M: Object, S: Serializer>(value: &M, out: S) -> Result<S::Ok, S::Error> {
    let mut writer = Writer {
        map: out.serialize_map(None)?,
        result: Ok(()),
    };
    value.visit(value, &mut writer);
    writer.end()
}

pub(crate) fn write_variant<M: Variant, S: Serializer>(
    value: &M,
    out: S,
) -> Result<S::Ok, S::Error> {
    let mut tagged = Tagged {
        tag: M::TAG,
        writer: Writer {
            map: out.serialize_map(None)?,
            result: Ok(()),
        },
    };
    value.visit(value, &mut tagged);
    tagged.writer.end()
}

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn write_base64(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let byte = |i: usize| usize::from(chunk.get(i).copied().unwrap_or(0));
        let n = byte(0) << 16 | byte(1) << 8 | byte(2);
        for i in 0..4 {
            out.push(if i <= chunk.len() {
                char::from(BASE64[(n >> (18 - 6 * i)) & 63])
            } else {
                '='
            });
        }
    }
    out
}

pub(crate) fn read_base64(text: &str) -> Option<Vec<u8>> {
    let digits = text.trim_end_matches('=');
    if !text.len().is_multiple_of(4) || text.len() - digits.len() > 2 {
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
    // Bits that padding drops have to be zero, so every value has one spelling.
    (acc & ((1 << bits) - 1) == 0).then_some(out)
}

macro_rules! as_text {
    ($([$($generics:tt)*] $type:ty),*) => { $(
        impl<$($generics)*> Serialize for $type {
            fn serialize<W: Serializer>(&self, out: W) -> Result<W::Ok, W::Error> {
                out.collect_str(self)
            }
        }
    )* };
}

as_text!([] MofuBigInteger, [] MofuInstant, [const P: usize, const S: usize] MofuDecimal<P, S>);

fn from_text<'de, T, D>(input: D) -> Result<T, D::Error>
where
    T: FromStr<Err = MofuValidationError>,
    D: Deserializer<'de>,
{
    let text = String::deserialize(input)?;
    text.parse().map_err(D::Error::custom)
}

impl<'de> Deserialize<'de> for MofuBigInteger {
    fn deserialize<D: Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
        from_text(input)
    }
}

impl<'de> Deserialize<'de> for MofuInstant {
    fn deserialize<D: Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
        from_text(input)
    }
}

impl<'de, const P: usize, const S: usize> Deserialize<'de> for MofuDecimal<P, S> {
    fn deserialize<D: Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
        from_text(input)
    }
}
