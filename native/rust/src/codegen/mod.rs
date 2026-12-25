mod emoji;
mod emoji_data;
mod format;
#[cfg(feature = "json")]
mod json;
mod key;
mod macros;
mod model;
mod patch;
mod rule;
mod scalars;

pub use crate::{
    __brand as brand, __enumeration as enumeration, __form as form, __object as object,
    __patch as patch, __variant as variant,
};
pub use key::{Key, Op, Operand};
pub use model::{
    Brand, Cases, Collector, EnumKind, Enumeration, Kind, Model, Object, ObjectKind, TextKind,
    Variant, VariantKind, Visitor, brand_text, changed_fields, check_brand, check_draft, collect,
    convert, same, validate,
};
pub use patch::{Change, Patch, apply, diff};
pub use rule::{List, Nullable, Optional, Owned, Presence, Rule};
pub use scalars::{Test, Text};

#[cfg(feature = "json")]
pub use crate::{__json as json, __json_model as json_model};
#[cfg(feature = "json")]
pub use json::{Input, Payload, Reader, Style, deserialize, parse, serialize};
#[cfg(feature = "json")]
pub use {serde_core, serde_json};

/// The functions that spell out a field, named as in the schema. Generated files import all of them.
pub mod rules {
    pub use super::emoji::emoji;
    pub use super::model::model;
    pub use super::patch::Change as _;
    pub use super::rule::{control, property};
    pub use super::scalars::{
        base64, big_integer, boolean, bytes, date, date_time, decimal, email, ends_with, hostname,
        includes, instant, int64, integer, ipv4, number, slug, starts_with, text, time, trimmed,
        uint64, ulid, url, uuid,
    };
}

/// A default from the schema. The generator has already checked the text.
pub fn literal<T: std::str::FromStr<Err = crate::MofuValidationError>>(text: &str) -> T {
    text.parse().expect("mofu generate checks every default")
}
