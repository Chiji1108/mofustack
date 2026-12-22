// RFC 4648 section 4, standard alphabet, required padding and zero unused bits.
// No global Buffer, atob or DOM types needed.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function encodeBase64(value: Uint8Array) {
  let out = ''
  for (let i = 0; i < value.length; i += 3) {
    const n = (value[i]! << 16) | ((value[i + 1] ?? 0) << 8) | (value[i + 2] ?? 0)
    out += alphabet[n >> 18]! + alphabet[(n >> 12) & 63]!
    out += i + 1 < value.length ? alphabet[(n >> 6) & 63]! : '='
    out += i + 2 < value.length ? alphabet[n & 63]! : '='
  }
  return out
}

export function decodeBase64(text: string) {
  if (!text.length) return new Uint8Array()
  if (text.length % 4) return
  const end = text.length - (text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0)
  const out = new Uint8Array(Math.floor(end * 6 / 8))
  let bits = 0, n = 0, at = 0
  for (let i = 0; i < end; i++) {
    const digit = alphabet.indexOf(text[i]!)
    if (digit < 0) return
    n = (n << 6) | digit
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[at++] = n >> bits
    }
  }
  return n & ((1 << bits) - 1) ? undefined : out
}
