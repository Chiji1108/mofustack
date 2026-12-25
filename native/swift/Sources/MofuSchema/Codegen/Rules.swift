public import Foundation

/// The rules that a schema can give to a field.
@_spi(Codegen) public enum MofuRules {
    public static func text(
        min: Int? = nil, max: Int? = nil, format: MofuFormat? = nil, tests: [MofuTextTest] = []
    ) -> MofuTextRule {
        MofuTextRule(min: min, max: max, format: format) { value in
            for test in tests { if let issue = test.violation(value) { return issue } }
            return nil
        }
    }

    // Apps without this rule leave the table of emoji out of their binary.
    public static func emoji(allowUnqualified: Bool = false) -> MofuTextRule {
        MofuTextRule(min: nil, max: nil, format: nil) { value in
            Emoji.matches(value, allowUnqualified: allowUnqualified) ? nil : MofuIssue("format.emoji")
        }
    }

    public static func integer(min: Int64? = nil, max: Int64? = nil) -> MofuRule<Int64> {
        IntegerRule(min: min, max: max)
    }

    public static func number(min: Double? = nil, max: Double? = nil) -> MofuRule<Double> {
        NumberRule(min: min, max: max)
    }

    public static func boolean() -> MofuRule<Bool> { BooleanRule() }

    public static func int64(min: Int64? = nil, max: Int64? = nil) -> MofuRule<Int64> {
        ExactRule(min: min, max: max, key: Key.integer, text: String.init) { (text) throws(MofuValidationError) in
            try fixedWidth(text, "int64.range")
        }
    }

    public static func uint64(min: UInt64? = nil, max: UInt64? = nil) -> MofuRule<UInt64> {
        ExactRule(min: min, max: max, key: Key.unsigned, text: String.init) { (text) throws(MofuValidationError) in
            try fixedWidth(text, "uint64.range")
        }
    }

    public static func bigInteger(min: String? = nil, max: String? = nil) -> MofuRule<MofuBigInteger> {
        ExactRule(min: min.map(MofuBigInteger.init(unchecked:)), max: max.map(MofuBigInteger.init(unchecked:)),
                  key: Key.digits, text: \.description, read: MofuBigInteger.init(_:))
    }

    public static func decimal<Precision, Scale>(
        _: Precision.Type, _: Scale.Type, min: String? = nil, max: String? = nil
    ) -> MofuRule<MofuDecimal<Precision, Scale>> {
        ExactRule(min: min.map(literal), max: max.map(literal), codes: ("decimal.minimum", "decimal.maximum"),
                  key: { .digits($0.unscaled) }, text: \.description, padded: false, read: MofuDecimal.init(_:))
    }

    public static func instant() -> MofuRule<MofuInstant> {
        ExactRule(min: nil, max: nil, key: Key.instant, text: \.description, padded: false, read: MofuInstant.init(_:))
    }

    public static func bytes(min: Int? = nil, max: Int? = nil) -> MofuRule<Data> { BytesRule(min: min, max: max) }

    /// Any generated type.
    public static func model<Model: MofuGenerated>(_: Model.Type) -> MofuRule<Model> { Model.mofuRule }

    /// A value from the schema. The generator checked it.
    public static func literal(_ text: String) -> MofuBigInteger { try! MofuBigInteger(text) }
    public static func literal<P, S>(_ text: String) -> MofuDecimal<P, S> { try! MofuDecimal(text) }
    public static func literal(_ text: String) -> MofuInstant { try! MofuInstant(text) }

    private static func fixedWidth<T: FixedWidthInteger>(
        _ text: String, _ range: String
    ) throws(MofuValidationError) -> T {
        guard MofuBigInteger.isCanonical(text) else { throw MofuValidationError("integer.syntax") }
        guard let n = T(text) else { throw MofuValidationError(range) }
        return n
    }
}

/// A check on literal text. None of these runs an expression from the schema.
@_spi(Codegen) public enum MofuTextTest: Sendable {
    case trimmed
    case startsWith(String)
    case endsWith(String)
    case includes(String)

    func violation(_ value: String) -> MofuIssue? {
        switch self {
        case .trimmed:
            MofuText.isTrimmed(value) ? nil : MofuIssue("text.trimmed")
        case .startsWith(let text):
            value.utf8.starts(with: text.utf8) ? nil : MofuIssue("text.startsWith", expected: text)
        case .endsWith(let text):
            value.utf8.suffix(text.utf8.count).elementsEqual(text.utf8) ? nil : MofuIssue("text.endsWith", expected: text)
        case .includes(let text):
            value.utf8.indices.contains { value.utf8[$0...].starts(with: text.utf8) } ? nil : MofuIssue("text.includes", expected: text)
        }
    }
}

@_spi(Codegen) public final class MofuTextRule: MofuRule<String>, @unchecked Sendable {
    private let min: Int?, max: Int?
    private let format: MofuFormat?
    private let test: @Sendable (String) -> MofuIssue?

    init(min: Int?, max: Int?, format: MofuFormat?, test: @escaping @Sendable (String) -> MofuIssue?) {
        self.min = min
        self.max = max
        self.format = format
        self.test = test
    }

    /// The first rule that the text breaks.
    func violation(_ value: String) -> MofuIssue? {
        if min != nil || max != nil {
            let n = value.unicodeScalars.count
            if let issue = MofuSchema.violation(n, min, max, "text.minLength", "text.maxLength") { return issue }
        }
        if let format, !format.accepts(value) { return MofuIssue("format." + format.rawValue) }
        return test(value)
    }

    /// Identifiers store one spelling of formats that ignore case.
    func canonical(_ value: String) -> String { format?.canonical(value) ?? value }

    override func check(_ value: String, _ issues: inout [MofuIssue]) {
        if let issue = violation(value) { issues.append(issue) }
    }

    override func key(_ value: String) -> Key { .text(format?.key(value) ?? value) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> String? {
        input.text(&issues).flatMap { accept($0, &issues) }
    }

    override func write(_ value: String, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value)
    }
}

/// An integer that JavaScript and JSON numbers hold exactly.
private final class IntegerRule: MofuRule<Int64>, @unchecked Sendable {
    let min: Int64?, max: Int64?

    init(min: Int64?, max: Int64?) {
        self.min = min
        self.max = max
    }

    override func check(_ value: Int64, _ issues: inout [MofuIssue]) {
        if value.magnitude > 9_007_199_254_740_991 { issues.append(MofuIssue("integer.unsafe")) }
        else if let min, value < min { issues.append(MofuIssue("integer.minimum", limit: Double(min))) }
        else if let max, value > max { issues.append(MofuIssue("integer.maximum", limit: Double(max))) }
    }

    override func key(_ value: Int64) -> Key { .integer(value) }

    override func parse(_ text: String) throws(MofuValidationError) -> Int64 {
        guard try Digits(text).isInteger else { throw MofuValidationError("type.integer") }
        guard let value = Int64(text) else { throw MofuValidationError("integer.unsafe") }
        return value
    }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Int64? {
        guard case .number(let value) = input.raw, value.rounded(.towardZero) == value else {
            return input.mismatch("type.integer", &issues)
        }
        guard let n = Int64(exactly: value) else {
            issues.append(MofuIssue("integer.unsafe"))
            return nil
        }
        return accept(n, &issues)
    }

    override func write(_ value: Int64, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value)
    }
}

/// A finite binary64 number.
private final class NumberRule: MofuRule<Double>, @unchecked Sendable {
    let min: Double?, max: Double?

    init(min: Double?, max: Double?) {
        self.min = min
        self.max = max
    }

    override func check(_ value: Double, _ issues: inout [MofuIssue]) {
        if !value.isFinite { issues.append(MofuIssue("type.number")) }
        else if let min, value < min { issues.append(MofuIssue("number.minimum", limit: min)) }
        else if let max, value > max { issues.append(MofuIssue("number.maximum", limit: max)) }
    }

    override func key(_ value: Double) -> Key { .number(value) }

    override func parse(_ text: String) throws(MofuValidationError) -> Double {
        guard try Digits(text).isNumber, let value = Double(text) else { throw MofuValidationError("type.number") }
        return value == 0 ? 0 : value
    }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Double? {
        guard case .number(let value) = input.raw else { return input.mismatch("type.number", &issues) }
        return accept(value == 0 ? 0 : value, &issues)
    }

    override func write(_ value: Double, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value)
    }
}

private final class BooleanRule: MofuRule<Bool>, @unchecked Sendable {
    override func key(_ value: Bool) -> Key { .integer(value ? 1 : 0) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Bool? {
        guard case .bool(let value) = input.raw else { return input.mismatch("type.boolean", &issues) }
        return value
    }

    override func write(_ value: Bool, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value)
    }
}

/// A value that JSON carries as text, because its numbers lose digits.
private final class ExactRule<Value: Comparable & Sendable>: MofuRule<Value>, @unchecked Sendable {
    let min: Value?, max: Value?
    let codes: (low: String, high: String)
    let sortKey: @Sendable (Value) -> Key
    let text: @Sendable (Value) -> String
    /// Whether an input may have extra zeros that JSON may not.
    let padded: Bool
    let convert: @Sendable (String) throws(MofuValidationError) -> Value

    init(
        min: Value?, max: Value?, codes: (String, String) = ("wide.minimum", "wide.maximum"),
        key: @escaping @Sendable (Value) -> Key, text: @escaping @Sendable (Value) -> String, padded: Bool = true,
        read: @escaping @Sendable (String) throws(MofuValidationError) -> Value
    ) {
        self.min = min
        self.max = max
        self.codes = codes
        sortKey = key
        self.text = text
        self.padded = padded
        convert = read
    }

    override func check(_ value: Value, _ issues: inout [MofuIssue]) {
        if let min, value < min { issues.append(MofuIssue(codes.low, exactLimit: text(min))) }
        else if let max, value > max { issues.append(MofuIssue(codes.high, exactLimit: text(max))) }
    }

    override func key(_ value: Value) -> Key { sortKey(value) }

    override func parse(_ text: String) throws(MofuValidationError) -> Value {
        let digits = try Digits(text)
        return try convert(padded ? digits.withoutPadding() : text)
    }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Value? {
        guard let text = input.text(&issues) else { return nil }
        do throws(MofuValidationError) { return accept(try convert(text), &issues) }
        catch {
            issues += error.issues
            return nil
        }
    }

    override func write(_ value: Value, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(text(value))
    }
}

/// Binary data. JSON carries it as Base64.
private final class BytesRule: MofuRule<Data>, @unchecked Sendable {
    let min: Int?, max: Int?

    init(min: Int?, max: Int?) {
        self.min = min
        self.max = max
    }

    override func check(_ value: Data, _ issues: inout [MofuIssue]) {
        if let issue = violation(value.count, min, max, "bytes.minLength", "bytes.maxLength") { issues.append(issue) }
    }

    override func key(_ value: Data) -> Key { .bytes(value) }

    override func read(_ input: Input, _ issues: inout [MofuIssue]) -> Data? {
        guard let text = input.text(&issues) else { return nil }
        guard let data = Data(base64Encoded: text),
              data.base64EncodedString().utf8.elementsEqual(text.utf8) else {
            issues.append(MofuIssue("bytes.base64"))
            return nil
        }
        return accept(data, &issues)
    }

    override func write(_ value: Data, to encoder: any Encoder) throws {
        var out = encoder.singleValueContainer()
        try out.encode(value.base64EncodedString())
    }
}

/// The text of a number input. Swift alone also reads a plus sign, hexadecimal digits and words such as inf.
private struct Digits {
    let text: String
    let isInteger: Bool
    let isNumber: Bool

    init(_ text: String) throws(MofuValidationError) {
        if text.isEmpty { throw MofuValidationError("required") }
        var bytes = text.utf8[...]
        func take(_ byte: UInt8) -> Bool {
            guard bytes.first == byte else { return false }
            bytes = bytes.dropFirst()
            return true
        }
        func digits() -> Bool {
            let before = bytes.startIndex
            bytes = bytes.drop(while: { (48...57).contains($0) })
            return before != bytes.startIndex
        }
        self.text = text
        _ = take(45)
        var valid = digits()
        isInteger = valid && bytes.isEmpty
        if valid && take(46) { valid = digits() }
        if valid && (take(101) || take(69)) {
            _ = take(45) || take(43)
            valid = digits()
        }
        isNumber = valid && bytes.isEmpty
    }

    /// The digits that a canonical integer has, such as `32` for `0032`.
    func withoutPadding() throws(MofuValidationError) -> String {
        guard isInteger else { throw MofuValidationError("integer.syntax") }
        let negative = text.hasPrefix("-")
        let digits = text.dropFirst(negative ? 1 : 0).drop(while: { $0 == "0" })
        return digits.isEmpty ? "0" : (negative ? "-" : "") + digits
    }
}
