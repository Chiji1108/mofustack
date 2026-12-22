import dev.mofustack.generated.Event
import dev.mofustack.generated.EventForm

private inline fun measure(issuesPerPair: Int, run: (Int) -> Int): Long {
    val n = 20_000
    val samples = mutableListOf<Long>()
    repeat(11) { batch ->
        var count = 0
        val start = System.nanoTime()
        repeat(n) { count += run(it and 1) }
        val elapsed = System.nanoTime() - start
        check(count == n / 2 * issuesPerPair)
        if (batch >= 4) samples += elapsed / n
    }
    return samples.sorted()[3]
}

fun main() {
    val good = Event("Workshop", "host@example.org", 12, "2028-02-29", "2028-03-01")
    val bad = good.copy(capacity = 0, email = "x", endsOn = "2028-02-01")
    val events = listOf(good, bad)
    val edits = listOf("0012", "-")
    val drafts = events.mapIndexed { i, value -> EventForm(value).copy(capacity = edits[i]) }

    println(measure(1) { EventForm.Fields.capacity.validate(edits[it]).size })
    println(measure(3) { events[it].validate().size })
    println(measure(3) { drafts[it].validate().size })
}
