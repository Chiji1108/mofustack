// Preserve string encodings through options and nested lists without building a second tree.
struct MofuAsText<'a, T>(&'a T);

trait MofuTextWire {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error>;
}

impl<T: MofuTextWire> Serialize for MofuAsText<'_, T> {
    fn serialize<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        self.0.serialize_text(out)
    }
}

impl<T: MofuTextWire> MofuTextWire for Option<T> {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        match self {
            Some(value) => out.serialize_some(&MofuAsText(value)),
            None => out.serialize_none(),
        }
    }
}

impl<T: MofuTextWire> MofuTextWire for Vec<T> {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        out.collect_seq(self.iter().map(MofuAsText))
    }
}

// @if fixedWide
impl MofuTextWire for i64 {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        out.collect_str(self)
    }
}

impl MofuTextWire for u64 {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        out.collect_str(self)
    }
}
// @end

// @if bytes
impl MofuTextWire for Vec<u8> {
    fn serialize_text<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        out.serialize_str(&mofu_base64(self))
    }
}
// @end
