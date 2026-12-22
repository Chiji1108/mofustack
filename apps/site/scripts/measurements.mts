import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Reuse the recorded run. Refuse to relabel a row when the methodology changes.
const lines = readFileSync('../../docs/measurements.md', 'utf8').split('\n')
function table(header: string, labels: string[]) {
  const start = lines.findIndex(
    (line, i) => line.startsWith('| ' + header + ' |') && lines[i + 2]?.includes(labels[0]!),
  )
  assert(start > 0, 'Measurement table missing ' + header)
  const rows = labels.map((label, i) => {
    const cells = lines[start + 2 + i]!.split('|')
      .slice(1, -1)
      .map((s) => s.trim())
    assert(cells[0]?.includes(label), 'Check the measurement row for ' + label)
    return cells
  })
  assert(!lines[start + 2 + labels.length]!.startsWith('|'), 'Unexpected measurements in ' + header)
  return rows
}
function n(cell: string | undefined) {
  assert(cell && /^[0-9,]+$/.test(cell))
  return Number(cell.replaceAll(',', ''))
}
const profile = [
  'Mofu Schema',
  'Zod 4.6.7 · optional',
  'Zod 4.6.7 · exactOptional',
  'TypeBox 1.4.10',
  'Valibot 1.6.0',
  'ArkType 3.0.11 · DSL',
  'ArkType 3.0.11 · narrow',
  'Effect 4.2.1',
]
const rows = table(
  'ライブラリと書き方',
  profile.map((label) => label.split(' · ')[0]!),
)
assert(rows[1]![0]!.includes('`optional`') && rows[6]![0]!.includes('narrow'))
const features = table('宣言', ['icon: text()', '空白', 'icon: emoji()', '緩和', 'form(object', 'uint64'])
const native = table('環境', ['Swift', 'Rust', 'Kotlin/JVM'])
export const snapshot = {
  profile: rows.map((r, i) => ({
    label: profile[i]!,
    length: n(r[1]),
    diffs: n(r[2]),
    accepts: r[3] === '受理',
    gzip: n(r[4]),
    check: n(r[5]),
  })),
  features: features.map((r) => ({ min: n(r[1]), gzip: n(r[2]), emoji: n(r[3]), forms: n(r[4]) })),
  native: native.map((r) => ({
    label: r[0]!,
    source: n(r[1]),
    build: n(r[2]),
    binary: n(r[3]),
    field: n(r[4]),
    event: n(r[5]),
    form: n(r[6]),
  })),
}
