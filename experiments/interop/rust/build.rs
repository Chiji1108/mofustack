use std::{fs, path::Path, process::Command};

fn main() {
    if std::env::var_os("CARGO_FEATURE_MODELS").is_none() {
        return;
    }
    let protoc = protoc_bin_vendored::protoc_bin_path().expect("vendored protoc");
    let include = protoc_bin_vendored::include_path().expect("well-known types");
    let source = Path::new("../generated/receipt.proto");
    let newer = Path::new("../generated/receipt_v2.proto");
    let plugin = fs::canonicalize("../node_modules/.bin/protoc-gen-es")
        .expect("run npm ci in experiments/interop");
    println!("cargo:rerun-if-changed={}", source.display());
    println!("cargo:rerun-if-changed={}", newer.display());
    println!("cargo:rerun-if-changed=../package-lock.json");
    // Rust only knows v1. Generate both versions for the other ends of the transfer.
    prost_build::Config::new()
        .protoc_executable(&protoc)
        .compile_protos(&[source], &[Path::new("../generated"), &include])
        .expect("generate Rust bindings");
    fs::create_dir_all("../build/java").unwrap();
    fs::create_dir_all("../build/es").unwrap();
    let status = Command::new(&protoc)
        .args(["-I../generated", "-I"])
        .arg(&include)
        .args([
            "--java_out=../build/java",
            "--es_out=../build/es",
            "--es_opt=target=js+dts",
        ])
        .arg(format!("--plugin=protoc-gen-es={}", plugin.display()))
        .arg(source)
        .arg(newer)
        .status()
        .expect("start protoc");
    assert!(status.success(), "Java and ECMAScript generation failed");
}
