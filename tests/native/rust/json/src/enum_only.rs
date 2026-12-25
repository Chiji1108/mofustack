#[path = "../../../../../.build/conformance/enum/models.rs"]
pub mod models;

use models::Visibility;
use serde_json::json;

fn main() {
    assert_eq!(Visibility::parse(&json!("team")).unwrap(), Visibility::Team);
    let error = Visibility::parse(&json!("invalid")).unwrap_err();
    assert_eq!(error.issues[0].code, "enum.value");
    assert_eq!(
        error.issues[0].expected.as_deref(),
        Some("private, team, public")
    );
    assert_eq!(
        serde_json::to_value(Visibility::Private).unwrap(),
        "private"
    );
}
