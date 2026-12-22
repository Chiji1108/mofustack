/// A text control keeps incomplete edits, while the model remains numeric.
public struct MofuControl<T: Sendable>: Sendable {
    fileprivate let property: MofuProperty<T>
    fileprivate let convert: @Sendable (String) throws(MofuValidationError) -> T
    fileprivate let blank: T?

    public var name: String { property.name }

    public func issue(_ code: String) -> MofuIssue { property.issue(code) }

    public func issues(in issues: [MofuIssue]) -> [MofuIssue] {
        property.issues(in: issues)
    }

    fileprivate func read(_ text: String, into issues: inout [MofuIssue]) -> T? {
        if text.isEmpty {
            if let blank { return .some(blank) }
            issues.append(issue("required"))
            return nil
        }
        let value: T
        do throws(MofuValidationError) { value = try convert(text) }
        catch {
            issues += error.issues.map { $0.at(.key(name)) }
            return nil
        }
        let errors = property.validate(value)
        issues += errors
        return errors.isEmpty ? value : nil
    }

    public func validate(_ text: String) -> [MofuIssue] {
        var issues: [MofuIssue] = []
        _ = read(text, into: &issues)
        return issues
    }

    public func parse(_ text: String) throws(MofuValidationError) -> T {
        var issues: [MofuIssue] = []
        guard let value = read(text, into: &issues) else { throw MofuValidationError(issues: issues) }
        return value
    }
}

fileprivate enum MofuControls {
    static func integer(_ text: String) throws(MofuValidationError) -> Int64 {
        guard validSyntax(text, integer: true) else { throw mofuError("type.integer") }
        guard let value = Int64(text) else { throw mofuError("integer.unsafe") }
        return value
    }

    static func number(_ text: String) throws(MofuValidationError) -> Double {
        guard validSyntax(text, integer: false), let value = Double(text) else { throw mofuError("type.number") }
        return value == 0 ? 0 : value
    }

    // @if wide
    private static func whole(_ text: String) throws(MofuValidationError) -> String {
        guard validSyntax(text, integer: true) else { throw mofuError("integer.syntax") }
        let digits = text.dropFirst(text.hasPrefix("-") ? 1 : 0).drop(while: { $0 == "0" })
        return digits.isEmpty ? "0" : (text.hasPrefix("-") ? "-" : "") + digits
    }

    static func int64(_ text: String) throws(MofuValidationError) -> Int64 {
        guard let n = Int64(try whole(text)) else { throw mofuError("int64.range") }
        return n
    }

    static func uint64(_ text: String) throws(MofuValidationError) -> UInt64 {
        guard let n = UInt64(try whole(text)) else { throw mofuError("uint64.range") }
        return n
    }

    // @end
    // @if big
    static func bigInteger(_ text: String) throws(MofuValidationError) -> MofuBigInteger {
        try MofuBigInteger(whole(text))
    }

    // @end
    private static func validSyntax(_ s: String, integer: Bool) -> Bool {
        var bytes = s.utf8[...]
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
        _ = take(45)
        guard digits() else { return false }
        if !integer {
            if take(46) && !digits() { return false }
            if take(101) || take(69) {
                _ = take(45) || take(43)
                guard digits() else { return false }
            }
        }
        return bytes.isEmpty
    }
}
