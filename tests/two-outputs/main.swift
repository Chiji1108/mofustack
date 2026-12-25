import MofuSchema
import ProfileModels

// Profile and Event come from separate runs of mofu generate. Profile has a module of its own.
func report<M: MofuValidatable>(_ model: M) -> [[MofuPathPart]] {
    model.validate().map(\.path)
}

let event = Event(title: "", email: "host@example.org", capacity: 12, startsOn: "2028-02-29", endsOn: "2028-03-01")
precondition(report(Profile(name: "", bio: nil)) == [[.key("name")]])
precondition(report(event) == [[.key("title")]])
let issues: [MofuIssue] = Profile(name: "", bio: nil).validate() + event.validate()
precondition(Set(issues.map { $0.message(.ja) }).count == 1)
print("Swift · two generated modules share one issue type")
