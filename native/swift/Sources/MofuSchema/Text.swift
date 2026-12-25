/// Explicit input cleanup. Validation never calls normalize.
public enum MofuText: Sendable {
    case trim, asciiLower, asciiUpper

    private static func white(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.value {
        case 9...13, 32, 133, 160, 5760, 8192...8202, 8232, 8233, 8239, 8287, 12288: true
        default: false
        }
    }

    static func isTrimmed(_ text: String) -> Bool {
        let scalars = text.unicodeScalars
        return scalars.first.map(white) != true && scalars.last.map(white) != true
    }

    /// Apply the steps in order.
    public static func normalize(_ text: String, _ steps: Self...) -> String {
        steps.reduce(text) { input, step in
            switch step {
            case .trim:
                var scalars = input.unicodeScalars[...]
                while let first = scalars.first, white(first) { scalars = scalars.dropFirst() }
                while let last = scalars.last, white(last) { scalars = scalars.dropLast() }
                return String(scalars)
            case .asciiLower, .asciiUpper:
                let range: ClosedRange<UInt8> = step == .asciiLower ? 65...90 : 97...122
                let bytes = input.utf8.map { range.contains($0) ? $0 ^ 32 : $0 }
                return String(decoding: bytes, as: UTF8.self)
            }
        }
    }
}
