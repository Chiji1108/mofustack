use models::{MemberId, WorkshopId};

pub fn workshop_id(incoming: MemberId) -> WorkshopId {
    incoming
}
