import ts from 'ts-browser'
import files from '../generated/declarations.json' with { type: 'json' }
import type { Answer } from './engine.ts'

type Source = Extract<Answer, { type: 'types' }>
const virtual = new Map(Object.entries<string>(files))
const cached = new Map<string, ts.SourceFile>()
const entry = '/model.ts'
const settings: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2023,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  paths: {
    '@mofustack/schema': ['/schema/index.d.ts'],
    '@mofustack/schema/*': ['/schema/*.d.ts'],
    '@mofustack/forms': ['/forms/index.d.ts'],
  },
  strict: true,
  exactOptionalPropertyTypes: true,
  skipLibCheck: true,
  noEmit: true,
  types: [],
}
const host: ts.CompilerHost = {
  fileExists: (path) => virtual.has(path),
  readFile: (path) => virtual.get(path),
  getSourceFile: (path, target) => {
    const text = virtual.get(path)
    if (text === undefined) return
    if (path === entry) return ts.createSourceFile(path, text, target, true)
    if (!cached.has(path)) cached.set(path, ts.createSourceFile(path, text, target, true))
    return cached.get(path)
  },
  getDefaultLibFileName: () => '/lib/lib.es2023.d.ts',
  getCurrentDirectory: () => '/',
  getDirectories: () => [],
  getCanonicalFileName: (p) => p,
  useCaseSensitiveFileNames: () => true,
  getNewLine: () => '\n',
  writeFile: () => {
    throw new Error('The type checker is read only.')
  },
}

// Use the compiler's node spans so quoted strings and generic arguments stay intact.
const schemaSymbols = new Set(['Brand', 'BrandInput', 'Decimal', 'Instant'])
function multiline(source: string, external: Set<string>, reserved: Set<string>) {
  const file = ts.createSourceFile('type.ts', 'type T = ' + source, ts.ScriptTarget.ESNext, true)
  function format(node: ts.Node, depth: number): string {
    const text = node.getText(file)
    if (ts.isIdentifier(node) && ts.isTypeReferenceNode(node.parent) && node.parent.typeName === node) {
      if (schemaSymbols.has(text)) {
        if (reserved.has(text)) return 'import("@mofustack/schema").' + text
        external.add(text)
      }
      if (text === 'Uint8Array' && reserved.has(text)) return 'globalThis.Uint8Array'
    }
    if (ts.isTypeLiteralNode(node) && node.members.length) {
      const pad = '  '.repeat(depth)
      return (
        '{\n' +
        node.members.map((member) => pad + '  ' + format(member, depth + 1).replace(/;$/, '')).join('\n') +
        '\n' +
        pad +
        '}'
      )
    }
    const pieces: string[] = []
    let at = node.getStart(file)
    ts.forEachChild(node, (child) => {
      const start = child.getStart(file)
      if (start > at) pieces.push(file.text.slice(at, start))
      pieces.push(format(child, depth))
      at = child.end
    })
    if (!pieces.length) return text
    return pieces.join('') + file.text.slice(at, node.end)
  }
  const declaration = file.statements[0]
  return declaration && ts.isTypeAliasDeclaration(declaration) ? format(declaration.type, 0) : source
}

// A program with a closed in-memory file system. Never emit, load, or execute user code.
export function infer(request: Source) {
  const { names, clean, imports } = request
  const prefix = "import type { Infer as $Infer, Input as $Input } from '@mofustack/schema'\n" + imports
  const suffix = names
    .map((name) => `type $${name} = $Infer<typeof ${name}>\ntype $input$${name} = $Input<typeof ${name}>`)
    .join('\n')
  virtual.set(entry, prefix + clean + '\n' + suffix)
  const program = ts.createProgram([entry], settings, host)
  const file = program.getSourceFile(entry)!
  const checker = program.getTypeChecker()
  const issue = program.getSyntacticDiagnostics(file)[0] ?? program.getSemanticDiagnostics(file)[0]
  if (issue) {
    const at = file.getLineAndCharacterOfPosition(issue.start ?? 0)
    const line = Math.max(1, at.line + 2 - prefix.split('\n').length)
    return {
      type: 'error',
      line,
      column: at.character + 1,
      message: ts.flattenDiagnosticMessageText(issue.messageText, '\n'),
    } as const
  }
  const types = new Map<string, string>()
  const external = new Set<string>()
  const reserved = new Set(names)
  const inputNames = new Map<string, string>()
  for (const name of names) {
    let key = name + 'Input'
    for (let i = 2; reserved.has(key); i++) key = name + 'Input' + i
    reserved.add(key)
    inputNames.set(name, key)
  }
  for (const node of file.statements)
    if (ts.isTypeAliasDeclaration(node) && node.name.text.startsWith('$')) {
      const value = checker.getTypeAtLocation(node)
      const flags =
        ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.InTypeAlias |
        ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope
      const text = checker.typeToString(value, node, flags)
      types.set(node.name.text, multiline(text, external, reserved))
    }
  const blocks = names.flatMap((name) => {
    const out = types.get('$' + name)!
    const input = types.get('$input$' + name)!
    return [
      `// Infer<typeof ${name}>\nexport type ${name} = ${out}`,
      `// Input<typeof ${name}>\nexport type ${inputNames.get(name)} = ${input === out ? name : input}`,
    ]
  })
  if (external.size)
    blocks.unshift(`import type { ${[...external].sort().join(', ')} } from '@mofustack/schema'`)
  return {
    type: 'file',
    model: request.model,
    models: request.models,
    imports,
    moduleText: request.moduleText,
    filename: 'inferred.ts',
    text: blocks.join('\n\n') + '\n',
  } as const
}
