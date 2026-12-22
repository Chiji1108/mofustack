// Unicode Emoji __VERSION__. Nodes and intervals are read without allocating.
#[rustfmt::skip]
static MOFU_EMOJI: &[u8] = &[
__DATA__
];

fn mofu_emoji(text: &str, allow_unqualified: bool) -> bool {
    const ROOT: usize = __ROOT__;
    let byte = |i: usize| usize::from(MOFU_EMOJI[i]);
    let word = |i| byte(i) * 256 + byte(i + 1);
    let mut state = ROOT;
    for scalar in text.chars() {
        let n = scalar as usize;
        let mut low = word(2 * state) >> 2;
        let mut high = word(2 * state + 2) >> 2;
        let mut next = None;
        while low < high {
            let mid = (low + high) / 2;
            let i = (ROOT + 2) * 2 + mid * 5;
            let start = word(i) * 256 + byte(i + 2);
            let edge = word(i + 3);
            if n < start {
                high = mid;
            } else if n > start + (edge >> 9) {
                low = mid + 1;
            } else {
                next = Some(edge & 511);
                break;
            }
        }
        let Some(found) = next else {
            return false;
        };
        state = found;
    }
    let status = word(2 * state) & 3;
    status == 1 || (status == 2 && allow_unqualified)
}
