import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const manifest = '.mofu.json'
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

function read(path: string): Buffer | undefined {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return undefined
  if (!stat.isFile()) throw new Error(`Expected a regular file at ${path}. Move the conflicting entry first.`)
  return readFileSync(path)
}

function inventory(content: Buffer | undefined) {
  const files = new Map<string, string>()
  if (!content) return files
  const invalid = new Error(`Invalid ${manifest}. Restore the generated manifest or use an empty outDir.`)
  let data: unknown
  try {
    data = JSON.parse(content.toString('utf8'))
  } catch {
    throw invalid
  }
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 ||
      !('files' in data) || !data.files || typeof data.files !== 'object' || Array.isArray(data.files)) throw invalid
  for (const [name, hash] of Object.entries(data.files)) {
    if (!/^(Models\.swift|Models\.kt|models\.rs|Cargo\.toml|schema\.ir\.json|[A-Z][a-zA-Z0-9]*\.schema\.json)$/.test(name) ||
        typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw invalid
    files.set(name, hash)
  }
  return files
}

function replace(path: string, content: string) {
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, content, { flag: 'wx' })
  try {
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
}

export function syncOutputs(dir: string, desired: ReadonlyMap<string, string>, check: boolean): number {
  const show = (name: string) => relative(process.cwd(), join(dir, name))
  const old = inventory(read(join(dir, manifest)))
  const ordered = Array.from(desired).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  const files = Object.fromEntries(ordered.map(([name, content]) => [name, digest(content)]))
  const planned = new Map(desired)
  planned.set(manifest, JSON.stringify({ version: 1, files }, null, 2) + '\n')

  const changes: string[] = []
  const writes = new Map<string, string>()
  const removals: string[] = []
  for (const [name, content] of planned) {
    const stored = read(join(dir, name))
    if (stored?.equals(Buffer.from(content))) continue
    if (!check && stored && name !== manifest && !old.has(name)) {
      throw new Error(`Refusing to overwrite unrelated file ${show(name)}. Choose another outDir.`)
    }
    changes.push(`${stored ? 'stale' : 'missing'}  ${show(name)}`)
    writes.set(name, content)
  }

  for (const [name, hash] of old) {
    if (planned.has(name)) continue
    const stored = read(join(dir, name))
    if (!stored) continue
    if (!check && digest(stored) !== hash) {
      throw new Error(`Obsolete output ${show(name)} has local edits. Move it before regenerating.`)
    }
    changes.push(`obsolete  ${show(name)}`)
    removals.push(name)
  }

  if (check && changes.length) {
    console.error(changes.join('\n') + '\nRun mofu generate to refresh the outputs.')
    return 1
  }
  if (!changes.length) {
    console.log(`Mofu checked ${desired.size} outputs. All up to date.`)
    return 0
  }

  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  // Keep the previous inventory until all generated files are in place.
  for (const [name, content] of writes) {
    if (name !== manifest) replace(join(dir, name), content)
  }
  for (const name of removals) rmSync(join(dir, name))
  const next = writes.get(manifest)
  if (next) replace(join(dir, manifest), next)
  console.log(`Mofu generated ${desired.size} outputs in ${relative(process.cwd(), dir) || '.'}/`)
  return 0
}
