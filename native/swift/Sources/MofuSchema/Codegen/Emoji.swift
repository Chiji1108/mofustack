import Foundation

/// Walks the automaton that packages/schema builds from the Unicode data. Every platform uses the same one.
enum Emoji {
    private static let data = Data(base64Encoded: EmojiTable.base64)!

    private static func word(_ i: Int) -> Int {
        Int(data[i]) * 256 + Int(data[i + 1])
    }

    static func matches(_ text: String, allowUnqualified: Bool) -> Bool {
        let root = EmojiTable.root
        var state = root
        for scalar in text.unicodeScalars {
            let n = Int(scalar.value)
            var low = word(2 * state) >> 2
            var high = word(2 * state + 2) >> 2
            state = -1
            while low < high {
                let mid = (low + high) / 2
                let i = (root + 2) * 2 + mid * 5
                let start = word(i) * 256 + Int(data[i + 2])
                let edge = word(i + 3)
                if n < start { high = mid }
                else if n > start + (edge >> 9) { low = mid + 1 }
                else { state = edge & 511; break }
            }
            if state < 0 { return false }
        }
        let status = word(2 * state) & 3
        return status == 1 || (status == 2 && allowUnqualified)
    }
}
