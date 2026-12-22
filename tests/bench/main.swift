import Dispatch

// Alternate valid and invalid edits. Count every issue to keep the checked work observable.
func measure(_ issuesPerPair: Int, _ run: (Int) -> Int) -> UInt64 {
    let n = 20_000
    var samples: [UInt64] = []
    for batch in 0..<11 {
        var count = 0
        let start = DispatchTime.now().uptimeNanoseconds
        for i in 0..<n { count += run(i & 1) }
        let elapsed = DispatchTime.now().uptimeNanoseconds - start
        precondition(count == n / 2 * issuesPerPair)
        if batch >= 4 { samples.append(elapsed / UInt64(n)) }
    }
    return samples.sorted()[3]
}

let good = Event(title: "Workshop", email: "host@example.org", capacity: 12,
                 startsOn: "2028-02-29", endsOn: "2028-03-01")
var bad = good
bad.capacity = 0
bad.email = "x"
bad.endsOn = "2028-02-01"
let events = [good, bad]
let edits = ["0012", "-"]
var drafts = events.map(EventForm.init)
for i in edits.indices { drafts[i].capacity = edits[i] }

print(measure(1) { EventForm.Fields.capacity.validate(edits[$0]).count })
print(measure(3) { events[$0].validate().count })
print(measure(3) { drafts[$0].validate().count })
