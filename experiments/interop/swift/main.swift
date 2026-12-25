import Foundation
import MofuSchema
import SQLite3

// The lab binds checked native fields directly. Only the TypeScript boundary uses JSON.
private struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ message: String) { description = message }
}

private func database<T>(_ file: URL, create: Bool = false, _ run: (OpaquePointer) throws -> T) throws -> T {
    var handle: OpaquePointer?
    let mode = create ? SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE : SQLITE_OPEN_READONLY
    let result = sqlite3_open_v2(file.path, &handle, mode, nil)
    defer { sqlite3_close(handle) }
    guard result == SQLITE_OK, let handle else { throw Failure("Cannot open \(file.path)") }
    return try run(handle)
}

private func statement<T>(_ db: OpaquePointer, _ sql: String, _ run: (OpaquePointer) throws -> T) throws -> T {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else {
        throw Failure(String(cString: sqlite3_errmsg(db)))
    }
    defer { sqlite3_finalize(stmt) }
    return try run(stmt)
}

private func bind(_ s: OpaquePointer, _ r: Receipt) throws {
    let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
    func index(_ name: String) -> Int32 {
        let n = sqlite3_bind_parameter_index(s, ":" + name)
        precondition(n > 0, "No parameter named \(name)")
        return n
    }
    func check(_ code: Int32) throws {
        guard code == SQLITE_OK else { throw Failure("SQLite bind error \(code)") }
    }
    func string(_ key: String, _ value: String) throws {
        // sqlite3_bind_text(...,-1,...) stops at embedded NUL.
        try value.withCString { ptr in
            try check(sqlite3_bind_text(s, index(key), ptr, Int32(value.utf8.count), transient))
        }
    }
    func integer(_ key: String, _ value: Int64) throws {
        try check(sqlite3_bind_int64(s, index(key), value))
    }
    func bytes(_ key: String, _ data: Data) throws {
        if data.isEmpty {
            // A nil C pointer would bind SQL NULL.
            try check(sqlite3_bind_zeroblob(s, index(key), 0))
        } else {
            try data.withUnsafeBytes { raw in
                try check(sqlite3_bind_blob(s, index(key), raw.baseAddress, Int32(raw.count), transient))
            }
        }
    }
    try string("id", r.id.rawValue)
    try string("title", r.title)
    try integer("seats", r.seats)
    try integer("balance", r.balance)
    try bytes("sequence", withUnsafeBytes(of: r.sequence.bigEndian) { Data($0) })
    try string("reference", r.reference.description)
    try string("price", r.price.description)
    try string("currency", r.currency.rawValue)
    try check(sqlite3_bind_double(s, index("ratio"), r.ratio))
    try integer("paid", r.paid ? 1 : 0)
    try string("day", r.day)
    try string("opens", r.opens)
    try string("created_at", r.createdAt.description)
    try bytes("ticket", r.ticket)
    switch r.memo {
    case .missing:
        try integer("memo_present", 0)
        try check(sqlite3_bind_null(s, index("memo")))
    case .value(let text):
        try integer("memo_present", 1)
        if let text { try string("memo", text) }
        else { try check(sqlite3_bind_null(s, index("memo"))) }
    }
}

private func store(_ rows: [Receipt], ratios: [ReceiptPatch], in file: URL) throws {
    let ddl = try String(contentsOfFile: "generated/schema.sql", encoding: .utf8)
    let insert = try String(contentsOfFile: "generated/insert.sql", encoding: .utf8)
    try database(file, create: true) { db in
        func execute(_ sql: String) throws {
            guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else {
                throw Failure(String(cString: sqlite3_errmsg(db)))
            }
        }
        try execute("BEGIN")
        try execute(ddl)
        try statement(db, insert) { s in
            for row in rows {
                try bind(s, row.validated())
                guard sqlite3_step(s) == SQLITE_DONE, sqlite3_reset(s) == SQLITE_OK,
                      sqlite3_clear_bindings(s) == SQLITE_OK else {
                    throw Failure(String(cString: sqlite3_errmsg(db)))
                }
            }
        }
        try execute(String(contentsOfFile: "ratios.sql", encoding: .utf8))
        try statement(db, "INSERT INTO ratio_samples (ratio) VALUES (?)") { s in
            for patch in ratios {
                guard let ratio = try patch.validated().ratio,
                      sqlite3_bind_double(s, 1, ratio) == SQLITE_OK, sqlite3_step(s) == SQLITE_DONE,
                      sqlite3_reset(s) == SQLITE_OK else { throw Failure("Invalid ratio sample") }
            }
        }
        try execute("COMMIT")
    }
}

private func loadRatios(_ file: URL) throws -> [ReceiptPatch] {
    try database(file) { db in
        try statement(db, "SELECT ratio FROM ratio_samples ORDER BY rowid") { s in
            var edits = [ReceiptPatch]()
            while true {
                switch sqlite3_step(s) {
                case SQLITE_DONE: return edits
                case SQLITE_ROW:
                    guard sqlite3_column_type(s, 0) == SQLITE_FLOAT else { throw Failure("Expected REAL") }
                    edits.append(try ReceiptPatch(ratio: sqlite3_column_double(s, 0)).validated())
                default: throw Failure(String(cString: sqlite3_errmsg(db)))
                }
            }
        }
    }
}

private func load(_ file: URL) throws -> [Receipt] {
    try database(file) { db in
        try statement(db, "SELECT * FROM receipts ORDER BY rowid") { s in
            let indices = Dictionary(uniqueKeysWithValues: (0..<sqlite3_column_count(s)).map {
                (String(cString: sqlite3_column_name(s, $0)), $0)
            })
            func column(_ key: String, _ type: Int32) throws -> Int32 {
                guard let n = indices[key], sqlite3_column_type(s, n) == type else { throw Failure(key) }
                return n
            }
            func string(_ key: String) throws -> String {
                let i = try column(key, SQLITE_TEXT)
                let buffer = UnsafeBufferPointer(start: sqlite3_column_text(s, i), count: Int(sqlite3_column_bytes(s, i)))
                guard let text = String(validating: buffer, as: UTF8.self) else { throw Failure("UTF-8 \(key)") }
                return text
            }
            func bytes(_ key: String) throws -> Data {
                let i = try column(key, SQLITE_BLOB)
                let count = Int(sqlite3_column_bytes(s, i))
                if count == 0 { return Data() }
                guard let bytes = sqlite3_column_blob(s, i) else { throw Failure(key) }
                return Data(bytes: bytes, count: count)
            }
            func integer(_ key: String) throws -> Int64 {
                sqlite3_column_int64(s, try column(key, SQLITE_INTEGER))
            }
            var result: [Receipt] = []
            while true {
                let step = sqlite3_step(s)
                if step == SQLITE_DONE { return result }
                guard step == SQLITE_ROW else { throw Failure(String(cString: sqlite3_errmsg(db))) }
                let sequence = try bytes("sequence")
                let paid = try integer("paid")
                guard sequence.count == 8, [0, 1].contains(paid),
                      let currency = ReceiptCurrency(rawValue: try string("currency")) else {
                    throw Failure("Invalid stored scalar")
                }
                let memo: MofuField<String?>
                switch (try integer("memo_present"), sqlite3_column_type(s, indices["memo"]!)) {
                case (0, SQLITE_NULL): memo = .missing
                case (1, SQLITE_NULL): memo = .value(nil)
                case (1, SQLITE_TEXT): memo = .value(try string("memo"))
                default: throw Failure("Invalid memo state")
                }
                let row = try Receipt(
                    id: ReceiptId(string("id")), title: string("title"), seats: integer("seats"),
                    balance: integer("balance"), sequence: sequence.reduce(UInt64(0)) { ($0 << 8) | UInt64($1) },
                    reference: MofuBigInteger(string("reference")), price: MofuDecimal<_24, _2>(string("price")),
                    currency: currency, ratio: sqlite3_column_double(s, column("ratio", SQLITE_FLOAT)),
                    paid: paid == 1, day: string("day"), opens: string("opens"),
                    createdAt: MofuInstant(string("created_at")), ticket: bytes("ticket"), memo: memo
                ).validated()
                guard row.price.description == (try string("price")), row.createdAt.description == (try string("created_at")),
                      row.id.rawValue == (try string("id")) else { throw Failure("Noncanonical storage") }
                result.append(row)
            }
        }
    }
}

private func compare(_ expected: [Receipt], _ actual: [Receipt]) throws {
    guard actual.count == expected.count else { throw Failure("Row count mismatch") }
    for (a, b) in zip(expected, actual) {
        guard a == b, a.title.utf8.elementsEqual(b.title.utf8), a.ratio.bitPattern == b.ratio.bitPattern else {
            throw Failure("Value changed for \(a.id.rawValue)")
        }
        if case let (.value(x?), .value(y?)) = (a.memo, b.memo), !x.utf8.elementsEqual(y.utf8) {
            throw Failure("UTF-8 changed for \(a.id.rawValue)")
        }
    }
}

private func sortedIDs(_ rows: [Receipt]) -> [String: [String]] {
    let order: [String: (Receipt, Receipt) -> Bool] = [
        "id": Receipt.OrderBy.id,
        "title": Receipt.OrderBy.title,
        "seats": Receipt.OrderBy.seats,
        "balance": Receipt.OrderBy.balance,
        "sequence": Receipt.OrderBy.sequence,
        "reference": Receipt.OrderBy.reference,
        "price": Receipt.OrderBy.price,
        "currency": Receipt.OrderBy.currency,
        "ratio": Receipt.OrderBy.ratio,
        "paid": Receipt.OrderBy.paid,
        "day": Receipt.OrderBy.day,
        "opens": Receipt.OrderBy.opens,
        "createdAt": Receipt.OrderBy.createdAt,
        "ticket": Receipt.OrderBy.ticket,
        "memo": Receipt.OrderBy.memo,
    ]
    return order.mapValues { rows.sorted(by: $0).map(\.id.rawValue) }
}

private let work = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
private let rows = try MofuJSON.restore([Receipt].self, from: Data(contentsOf: work.appending(path: "input.json")))
private let changes = try MofuJSON.restore([ReceiptPatch].self, from: Data(contentsOf: work.appending(path: "patches.json")))
private let saves = try MofuJSON.restore([Receipt].self, from: Data(contentsOf: work.appending(path: "saves.json")))
do {
    _ = try MofuJSON.restore([Receipt].self, from: Data(contentsOf: work.appending(path: "incomplete.json")))
    preconditionFailure("A stored receipt lost its currency")
} catch let error as MofuValidationError {
    precondition(error.issues.count == 1 && error.issues[0].code == "required")
    precondition(error.issues[0].path == [.index(1), .key("currency")])
}
private var current = rows[0]
private var deltas: [ReceiptPatch] = []
private let applied = try changes.map { patch in
    let next = try patch.applying(to: current)
    let delta = try ReceiptPatch.diff(from: current, to: next)
    let restored = try delta.applying(to: current)
    precondition(restored.sameValue(as: next))
    deltas.append(delta)
    current = next
    return next
}
try compare(saves, applied)
try JSONEncoder().encode(deltas).write(to: work.appending(path: "swift-diffs.json"))

private let create = CommandLine.arguments[2] == "create"
private let file = work.appending(path: create ? "a.sqlite" : "b.sqlite")
private let ratios = try MofuJSON.restore([ReceiptPatch].self, from: Data(contentsOf: work.appending(path: "ratios.json")))
if create { try store(rows, ratios: ratios, in: file) }
private let readings = try loadRatios(file)
precondition(readings.map { $0.ratio?.bitPattern } == ratios.map { $0.ratio?.bitPattern })
try JSONEncoder().encode(readings).write(to: work.appending(path: create ? "ratios-a.json" : "ratios-b.json"))
private let back = try load(file)
try compare(rows, back)
try JSONEncoder().encode(sortedIDs(back)).write(to: work.appending(path: create ? "swift-a-order.json" : "swift-b-order.json"))
try JSONEncoder().encode(back).write(to: work.appending(path: create ? "swift-a.json" : "swift-b.json"))
print("Swift ↔ SQLite \(String(cString: sqlite3_libversion())) · \(file.lastPathComponent) · \(back.count) complete rows")
