// MARK: - Exact values

// @if digits
fileprivate func mofuIntegerLiteral(_ text: String) -> Bool {
    if text.utf8.elementsEqual("0".utf8) { return true }
    let digits = text.utf8.dropFirst(text.utf8.first == 45 ? 1 : 0)
    return !digits.isEmpty && digits.first != 48 && digits.allSatisfy { (48...57).contains($0) }
}

// @end
extension MofuRules {
    static func exact<T>(
        _ parse: @escaping @Sendable (String) throws(MofuValidationError) -> T,
        check: @escaping @Sendable (T) -> [MofuIssue] = { _ in [] }
    ) -> MofuRule<T> {
        // @if json
        return MofuRule(check: check, read: { input in
            guard let text = input.text() else { return nil }
            do throws(MofuValidationError) { return input.checked(try parse(text), check) }
            catch { input.append(error.issues); return nil }
        })
        // @else
        return MofuRule(check: check)
        // @end
    }
}
