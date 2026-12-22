// Exercise every finite binary64 exponent with both signs. Include exact powers, their immediate
// neighbors and an irregular significand. The original bits are independent of any JSON decoder.
export function binary64Matrix() {
  const view = new DataView(new ArrayBuffer(8))
  const mask = (1n << 52n) - 1n
  const rows = []
  let fractions = 0x53414d504c45n
  for (let exponent = 0n; exponent < 2047n; exponent++) {
    fractions = (fractions * 6364136223846793005n + 1442695040888963407n) & mask
    for (const sign of [0n, 1n]) for (const part of [0n, 1n, mask, fractions]) {
      const bits = sign << 63n | exponent << 52n | part
      view.setBigUint64(0, bits)
      const ratio = view.getFloat64(0)
      const id = '0x' + bits.toString(16).padStart(16, '0')
      const wire = Object.is(ratio, -0) ? '{"ratio":-0}' : JSON.stringify({ ratio })
      // The two zero encodings denote one value in Mofu.
      const expected = { value: { ratio: ratio || 0 } }
      rows.push({ id, wire, expected })
    }
  }
  return rows
}
