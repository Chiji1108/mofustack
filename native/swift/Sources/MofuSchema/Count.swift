/// A number in a type, such as the 12 and the 2 of `MofuDecimal<_12, _2>`.
///
/// Swift's own integer parameters need the runtime of macOS 26 and iOS 26.
public protocol MofuCount: Sendable {
    static var value: Int { get }
}

/// A number that ends with `Digit`. 100 is `MofuCountPair<_10, _0>`.
public enum MofuCountPair<Tens: MofuCount, Digit: MofuCount>: MofuCount {
    public static var value: Int { Tens.value * 10 + Digit.value }
}

public enum _0: MofuCount { public static var value: Int { 0 } }
public enum _1: MofuCount { public static var value: Int { 1 } }
public enum _2: MofuCount { public static var value: Int { 2 } }
public enum _3: MofuCount { public static var value: Int { 3 } }
public enum _4: MofuCount { public static var value: Int { 4 } }
public enum _5: MofuCount { public static var value: Int { 5 } }
public enum _6: MofuCount { public static var value: Int { 6 } }
public enum _7: MofuCount { public static var value: Int { 7 } }
public enum _8: MofuCount { public static var value: Int { 8 } }
public enum _9: MofuCount { public static var value: Int { 9 } }

public typealias _10 = MofuCountPair<_1, _0>
public typealias _11 = MofuCountPair<_1, _1>
public typealias _12 = MofuCountPair<_1, _2>
public typealias _13 = MofuCountPair<_1, _3>
public typealias _14 = MofuCountPair<_1, _4>
public typealias _15 = MofuCountPair<_1, _5>
public typealias _16 = MofuCountPair<_1, _6>
public typealias _17 = MofuCountPair<_1, _7>
public typealias _18 = MofuCountPair<_1, _8>
public typealias _19 = MofuCountPair<_1, _9>
public typealias _20 = MofuCountPair<_2, _0>
public typealias _21 = MofuCountPair<_2, _1>
public typealias _22 = MofuCountPair<_2, _2>
public typealias _23 = MofuCountPair<_2, _3>
public typealias _24 = MofuCountPair<_2, _4>
public typealias _25 = MofuCountPair<_2, _5>
public typealias _26 = MofuCountPair<_2, _6>
public typealias _27 = MofuCountPair<_2, _7>
public typealias _28 = MofuCountPair<_2, _8>
public typealias _29 = MofuCountPair<_2, _9>
public typealias _30 = MofuCountPair<_3, _0>
public typealias _31 = MofuCountPair<_3, _1>
public typealias _32 = MofuCountPair<_3, _2>
public typealias _33 = MofuCountPair<_3, _3>
public typealias _34 = MofuCountPair<_3, _4>
public typealias _35 = MofuCountPair<_3, _5>
public typealias _36 = MofuCountPair<_3, _6>
public typealias _37 = MofuCountPair<_3, _7>
public typealias _38 = MofuCountPair<_3, _8>
public typealias _39 = MofuCountPair<_3, _9>
public typealias _40 = MofuCountPair<_4, _0>
public typealias _41 = MofuCountPair<_4, _1>
public typealias _42 = MofuCountPair<_4, _2>
public typealias _43 = MofuCountPair<_4, _3>
public typealias _44 = MofuCountPair<_4, _4>
public typealias _45 = MofuCountPair<_4, _5>
public typealias _46 = MofuCountPair<_4, _6>
public typealias _47 = MofuCountPair<_4, _7>
public typealias _48 = MofuCountPair<_4, _8>
public typealias _49 = MofuCountPair<_4, _9>
public typealias _50 = MofuCountPair<_5, _0>
public typealias _51 = MofuCountPair<_5, _1>
public typealias _52 = MofuCountPair<_5, _2>
public typealias _53 = MofuCountPair<_5, _3>
public typealias _54 = MofuCountPair<_5, _4>
public typealias _55 = MofuCountPair<_5, _5>
public typealias _56 = MofuCountPair<_5, _6>
public typealias _57 = MofuCountPair<_5, _7>
public typealias _58 = MofuCountPair<_5, _8>
public typealias _59 = MofuCountPair<_5, _9>
public typealias _60 = MofuCountPair<_6, _0>
public typealias _61 = MofuCountPair<_6, _1>
public typealias _62 = MofuCountPair<_6, _2>
public typealias _63 = MofuCountPair<_6, _3>
public typealias _64 = MofuCountPair<_6, _4>
public typealias _65 = MofuCountPair<_6, _5>
public typealias _66 = MofuCountPair<_6, _6>
public typealias _67 = MofuCountPair<_6, _7>
public typealias _68 = MofuCountPair<_6, _8>
public typealias _69 = MofuCountPair<_6, _9>
public typealias _70 = MofuCountPair<_7, _0>
public typealias _71 = MofuCountPair<_7, _1>
public typealias _72 = MofuCountPair<_7, _2>
public typealias _73 = MofuCountPair<_7, _3>
public typealias _74 = MofuCountPair<_7, _4>
public typealias _75 = MofuCountPair<_7, _5>
public typealias _76 = MofuCountPair<_7, _6>
public typealias _77 = MofuCountPair<_7, _7>
public typealias _78 = MofuCountPair<_7, _8>
public typealias _79 = MofuCountPair<_7, _9>
public typealias _80 = MofuCountPair<_8, _0>
public typealias _81 = MofuCountPair<_8, _1>
public typealias _82 = MofuCountPair<_8, _2>
public typealias _83 = MofuCountPair<_8, _3>
public typealias _84 = MofuCountPair<_8, _4>
public typealias _85 = MofuCountPair<_8, _5>
public typealias _86 = MofuCountPair<_8, _6>
public typealias _87 = MofuCountPair<_8, _7>
public typealias _88 = MofuCountPair<_8, _8>
public typealias _89 = MofuCountPair<_8, _9>
public typealias _90 = MofuCountPair<_9, _0>
public typealias _91 = MofuCountPair<_9, _1>
public typealias _92 = MofuCountPair<_9, _2>
public typealias _93 = MofuCountPair<_9, _3>
public typealias _94 = MofuCountPair<_9, _4>
public typealias _95 = MofuCountPair<_9, _5>
public typealias _96 = MofuCountPair<_9, _6>
public typealias _97 = MofuCountPair<_9, _7>
public typealias _98 = MofuCountPair<_9, _8>
public typealias _99 = MofuCountPair<_9, _9>
