import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { array, boolean, object, text, ValidationError } from '@mofustack/schema'
import { parseIR, toIR } from '@mofustack/schema/ir'
import { targets, type Target } from './config.js'
import { emit } from './emit/index.js'
import { syncOutputs } from './output.js'

const help = `mofu init                       Create mofu.schema.ts and mofu.config.ts
mofu generate [--config FILE]   Generate models, validators and Schema IR
mofu generate --check           Report stale, missing or obsolete outputs without writing

Run mofu generate after editing your schema. Paths are relative to mofu.config.ts.
Choose swift, kotlin, rust or json-schema in targets. Set codecs: false for native
validation without JSON libraries. Rust includes a local Cargo.toml by default.
Set rustCrate: null for models.rs alone, or targets: [] for just the IR.`

function init() {
  const files = ['mofu.schema.ts', 'mofu.config.ts']
  for (const file of files) {
    if (lstatSync(file, { throwIfNoEntry: false })) throw new Error(`${file} already exists. Run mofu generate or start in an empty directory.`)
  }
  for (const file of files) {
    const src = new URL(`./templates/${file}`, import.meta.url)
    writeFileSync(file, readFileSync(src), { flag: 'wx' })
  }
  console.log('Created mofu.schema.ts and mofu.config.ts. Run mofu generate.')
}

const configSchema = object({
  schema: text().nonempty().optional(),
  outDir: text().nonempty().optional(),
  targets: array(text()).optional(),
  codecs: boolean().default(true),
  ordering: boolean().default(false),
  kotlinPackage: text().nonempty().default('dev.mofustack.generated'),
  rustCrate: text().nonempty().nullable().default('mofu-models'),
})

function target(name: string): Target {
  const supported = targets.find(entry => entry === name)
  if (!supported) throw new Error(`Unknown target "${name}". Choose from ${targets.join(', ')}.`)
  return supported
}

async function load(file: string): Promise<Record<string, unknown>> {
  return import(pathToFileURL(file).href)
}

// An entry module may only re-export the declaration that failed.
function location(error: Error, source: string) {
  for (const line of error.stack?.split('\n').slice(1) ?? []) {
    const match = line.match(/(?: |\()(file:\/\/\S+):(\d+):(\d+)\)?$/)
    if (!match?.[1] || match[1].includes('/node_modules/')) continue
    const file = fileURLToPath(match[1])
    if (file === resolve(source) || /\.[mc]?ts$/.test(file)) {
      return `${relative(process.cwd(), file)}:${match[2]}:${match[3]}`
    }
  }
  return source
}

function hint(error: unknown) {
  if (!(error instanceof TypeError)) return ''
  const format = error.message.match(/^text\(\.\.\.\)\.(email|url|uuid|date|time|dateTime) is not a function$/)?.[1]
  return format ? `. Import ${format} from '@mofustack/schema' and use ${format}() directly.` : ''
}

export async function main(args: string[]): Promise<number> {
  let source = ''
  try {
    const { positionals, values } = parseArgs({
      args, allowPositionals: true,
      options: { config: { type: 'string' }, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    })
    if (values.help || !args.length) {
      console.log(help)
      return 0
    }
    if (positionals.length !== 1) throw new Error(help)
    if (positionals[0] === 'init' && !values.check && values.config === undefined) {
      init()
      return 0
    }
    if (positionals[0] !== 'generate') throw new Error(help)

    const configFile = resolve(values.config ?? 'mofu.config.ts')
    const base = dirname(configFile)
    source = relative(process.cwd(), configFile)
    if (values.config !== undefined && !existsSync(configFile)) {
      throw new Error('Config file missing. Check the path passed to --config.')
    }
    const raw = existsSync(configFile) ? (await load(configFile)).default : {}
    if (raw === undefined) throw new Error('Export the config with export default defineConfig({ … }).')
    const config = configSchema.parse(raw)
    const selected = config.targets?.map(target) ?? targets
    if (new Set(selected).size !== selected.length) throw new Error('List each target only once.')
    const schemaFile = resolve(base, config.schema ?? 'mofu.schema.ts')
    source = relative(process.cwd(), schemaFile)
    if (!existsSync(schemaFile)) throw new Error('Schema file missing. Run mofu init or set schema in your config.')
    const dir = resolve(base, config.outDir ?? 'generated')
    if (resolve(dir, 'schema.ir.json') === schemaFile) {
      throw new Error('The IR input would be overwritten. Choose another outDir for generated files.')
    }
    const ir = schemaFile.endsWith('.ir.json')
      ? parseIR(JSON.parse(readFileSync(schemaFile, 'utf8')))
      : toIR(await load(schemaFile))
    const outputs = emit(ir, selected, config)
    source = ''
    return syncOutputs(dir, outputs, values.check ?? false)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (source && error instanceof Error) source = location(error, source)
    const prefix = error instanceof ValidationError ? 'Invalid config\n' : ''
    console.error(`mofu  ${source}${source ? '  ' : ''}${prefix}${message}${hint(error)}`)
    return 2
  }
}
