//! Methods that every generated type offers. They are inherent, so nobody has to import a trait.

#[doc(hidden)]
#[macro_export]
macro_rules! __validate {
    ($name:ident) => {
        impl $name {
            /// Check every rule of the schema.
            pub fn validate(&self) -> ::std::result::Result<(), $crate::MofuValidationError> {
                $crate::codegen::validate(self, |_| ::std::vec::Vec::new())
            }

            /// Return the value if it follows every rule of the schema.
            pub fn validated(self) -> ::std::result::Result<Self, $crate::MofuValidationError> {
                self.validate()?;
                ::std::result::Result::Ok(self)
            }

            /// Check the schema, and then rules of your own.
            pub fn validate_with(
                &self,
                extra: impl ::std::ops::FnOnce(&Self) -> ::std::vec::Vec<$crate::MofuIssue>,
            ) -> ::std::result::Result<(), $crate::MofuValidationError> {
                $crate::codegen::validate(self, extra)
            }

            /// Return the value if it follows the schema, and then rules of your own.
            pub fn validated_with(
                self,
                extra: impl ::std::ops::FnOnce(&Self) -> ::std::vec::Vec<$crate::MofuIssue>,
            ) -> ::std::result::Result<Self, $crate::MofuValidationError> {
                self.validate_with(extra)?;
                ::std::result::Result::Ok(self)
            }

            /// Whether both values mean the same. UUIDs ignore case, and `09:00` is `09:00:00`.
            pub fn same_value(&self, other: &Self) -> bool {
                $crate::codegen::same(self, other)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __object {
    ($name:ident) => {
        impl $crate::codegen::Model for $name {
            type Kind = $crate::codegen::ObjectKind;
        }

        $crate::__validate!($name);

        impl $name {
            /// The fields whose meaning differs, in the order of the schema.
            pub fn changed_fields(&self, other: &Self) -> ::std::vec::Vec<&'static str> {
                $crate::codegen::changed_fields(self, other)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __variant {
    ($name:ident) => {
        impl $crate::codegen::Model for $name {
            type Kind = $crate::codegen::VariantKind;
        }

        $crate::__validate!($name);
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __enumeration {
    ($name:ident { $($case:ident = $wire:literal),* $(,)? }) => {
        impl $crate::codegen::Model for $name {
            type Kind = $crate::codegen::EnumKind;
        }

        impl $crate::codegen::Enumeration for $name {
            const CASES: &'static [Self] = Self::ALL;

            fn wire(self) -> &'static str {
                self.as_str()
            }
        }

        impl $name {
            /// Every value, in the order of the schema.
            pub const ALL: &'static [Self] = &[$(Self::$case),*];

            /// The value in the schema and in JSON.
            pub const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$case => $wire,)*
                }
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __brand {
    ($name:ident, $rule:expr) => {
        impl $crate::codegen::Model for $name {
            type Kind = $crate::codegen::TextKind;
        }

        impl $crate::codegen::Brand for $name {
            const RULE: $crate::codegen::Text = $rule;

            fn wrap(text: ::std::string::String) -> Self {
                Self(text)
            }

            fn text(&self) -> &str {
                &self.0
            }
        }

        impl $name {
            /// Check text without wrapping it.
            pub fn validate(text: &str) -> ::std::result::Result<(), $crate::MofuValidationError> {
                $crate::codegen::check_brand::<Self>(text)
            }

            /// The text in its canonical spelling.
            pub fn as_str(&self) -> &str {
                &self.0
            }
        }

        impl ::std::convert::TryFrom<::std::string::String> for $name {
            type Error = $crate::MofuValidationError;

            fn try_from(text: ::std::string::String) -> ::std::result::Result<Self, Self::Error> {
                $crate::codegen::brand_text(text)
            }
        }

        impl ::std::str::FromStr for $name {
            type Err = $crate::MofuValidationError;

            fn from_str(text: &str) -> ::std::result::Result<Self, Self::Err> {
                $crate::codegen::brand_text(::std::borrow::ToOwned::to_owned(text))
            }
        }

        impl ::std::fmt::Display for $name {
            fn fmt(&self, out: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
                out.write_str(&self.0)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __patch {
    ($name:ident, $target:ident) => {
        impl $name {
            /// Change the fields that this patch holds and check the result.
            pub fn apply_to(
                self,
                current: $target,
            ) -> ::std::result::Result<$target, $crate::MofuValidationError> {
                $crate::codegen::apply(self, current)
            }

            /// The patch that turns `before` into `after`.
            pub fn diff(
                before: &$target,
                after: &$target,
            ) -> ::std::result::Result<Self, $crate::MofuValidationError> {
                $crate::codegen::diff(before, after)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __form {
    ($name:ident, $target:ident) => {
        impl $name {
            /// Edit a copy of a saved value.
            pub fn edit(saved: $target) -> $crate::MofuEditor<Self> {
                $crate::MofuEditor::new(saved)
            }

            /// Check every input.
            pub fn validate(&self) -> ::std::result::Result<(), $crate::MofuValidationError> {
                $crate::codegen::check_draft(self)
            }

            /// Turn the inputs into the model.
            pub fn validated(self) -> ::std::result::Result<$target, $crate::MofuValidationError> {
                $crate::codegen::convert(self)
            }

            /// Turn the inputs into the model if it also follows rules of your own.
            pub fn validated_with(
                self,
                extra: impl ::std::ops::FnOnce(&$target) -> ::std::vec::Vec<$crate::MofuIssue>,
            ) -> ::std::result::Result<$target, $crate::MofuValidationError> {
                let value = $crate::codegen::convert(self)?;
                $crate::MofuValidationError::from_issues(extra(&value))?;
                ::std::result::Result::Ok(value)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
#[cfg(feature = "json")]
macro_rules! __json {
    ($name:ident) => {
        impl $name {
            /// Read a JSON value and report every rule that it breaks.
            pub fn parse(
                value: &$crate::codegen::serde_json::Value,
            ) -> ::std::result::Result<Self, $crate::MofuValidationError> {
                $crate::codegen::parse(value, false)
            }
        }

        impl $crate::codegen::serde_core::Serialize for $name {
            fn serialize<S: $crate::codegen::serde_core::Serializer>(
                &self,
                out: S,
            ) -> ::std::result::Result<S::Ok, S::Error> {
                $crate::codegen::serialize(self, out)
            }
        }

        impl<'de> $crate::codegen::serde_core::Deserialize<'de> for $name {
            fn deserialize<D: $crate::codegen::serde_core::Deserializer<'de>>(
                input: D,
            ) -> ::std::result::Result<Self, D::Error> {
                $crate::codegen::deserialize(input)
            }
        }
    };
}

#[doc(hidden)]
#[macro_export]
#[cfg(feature = "json")]
macro_rules! __json_model {
    ($name:ident) => {
        $crate::__json!($name);

        impl $name {
            /// Read a saved value. A missing key is an issue even if the schema has a default for it.
            pub fn restore(
                value: &$crate::codegen::serde_json::Value,
            ) -> ::std::result::Result<Self, $crate::MofuValidationError> {
                $crate::codegen::parse(value, true)
            }
        }
    };
}
