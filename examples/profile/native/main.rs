#[path = "../generated/models.rs"]
pub mod models;
use models::Profile;

fn main() -> serde_json::Result<()> {
    let profile: Profile = serde_json::from_str(r#"{"name":"Mofu 🐾","bio":null}"#)?;
    println!("{}", serde_json::to_string(&profile)?);
    Ok(())
}
