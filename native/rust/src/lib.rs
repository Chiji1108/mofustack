//! Shared types and rules for the models that [Mofu](https://mofustack.dev) generates.
//!
//! `mofu generate` turns a TypeScript schema into Rust structs. This crate holds everything those
//! structs have in common: issues and their messages, field rules, exact numbers, instants and the
//! editor behind generated forms. Generated files re-export it, so an application normally needs
//! one `use` for its models and these types.
//!
//! Enable the default `json` feature to read and write models with serde. Without it, the crate has
//! no dependencies.

mod big;
mod decimal;
mod editor;
mod field;
mod instant;
mod issue;
mod messages;
mod property;
mod text;

/// Building blocks for generated files. They can change in any release, together with the generator.
#[doc(hidden)]
pub mod codegen;

pub use big::MofuBigInteger;
pub use decimal::{MofuDecimal, MofuRounding};
pub use editor::{MofuDraft, MofuEditor};
pub use field::MofuField;
pub use instant::MofuInstant;
pub use issue::{MofuIssue, MofuLocale, MofuPathPart, MofuValidationError};
pub use property::{MofuControl, MofuProperty};
pub use text::MofuText;
