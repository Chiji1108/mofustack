//! Negative control. Run without the generated crate so serde_json uses its own default features.
use std::{fs, path::PathBuf};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = PathBuf::from(std::env::args_os().nth(1).ok_or("missing fixture path")?);
    let samples: Vec<serde_json::Value> =
        serde_json::from_slice(&fs::read(path.join("ratios.json"))?)?;
    let mut result = Vec::with_capacity(samples.len() * 8);
    for patch in samples {
        let ratio = patch["ratio"].as_f64().ok_or("expected a double")?;
        result.extend_from_slice(&ratio.to_be_bytes());
    }
    fs::write(path.join("ratios-default.bin"), result)?;
    Ok(())
}
