import { parse } from '@babel/parser'
import type { Node, TSTypeAliasDeclaration } from '@babel/types'
import * as schema from '@mofustack/schema'
import { form } from '@mofustack/forms'
import { builders, limits, methods } from './syntax.ts'
import { localize, type Locale } from '../locale.ts'

const constructors = new Map<string, (...args: never[]) => object>(
  builders.map((name) => [name, name === 'form' ? form : schema[name]]),
)
const chain = new Set<string>(methods)
const unsafe = new Set(['__proto__', 'constructor', 'prototype'])

export class DeclarationError extends Error {
  readonly line: number
  readonly column: number
  constructor(message: string, node?: Node) {
    super(message)
    this.line = node?.loc?.start.line ?? 1
    this.column = (node?.loc?.start.column ?? 0) + 1
  }
}

interface Binding {
  value: object
  size: number
  exported: boolean
}

/**
 * Read a closed subset of TypeScript's declaration syntax. Never compile or
 * evaluate the text as JavaScript. Identifiers have no ambient scope.
 */
export function declarations(source: string, lang: Locale = 'en') {
  const { t } = localize(lang)
  if (source.length > limits.source)
    throw new DeclarationError(
      t('Limit the declaration to 8,192 characters.', '宣言は8,192文字以内にしてください。'),
    )
  const tree = parse(source, { sourceType: 'module', plugins: ['typescript'], attachComment: false }).program
  const bindings = new Map<string, Binding>()
  const products = new WeakSet<object>()
  const imports: Node[] = []
  const exports: number[] = []
  const aliases: TSTypeAliasDeclaration[] = []
  const helpers = new Set<string>()
  const used = new Set<string>()
  const complex = t(
    'This example is too large or deeply nested for the browser.',
    'ブラウザーで扱えるサイズか、入れ子の深さを超えています。',
  )
  const grammar = t(
    'Use const declarations and Mofu builders only.',
    'const 宣言と Mofu の宣言 API を使ってください。',
  )
  let operations = 0
  let expanded = 0
  if (tree.interpreter || tree.directives.length) throw new DeclarationError(grammar, tree)
  function read(node: Node, level = 0): unknown {
    if (++operations > limits.operations || ++expanded > limits.expanded || level > limits.nesting) {
      throw new DeclarationError(complex, node)
    }
    const descend = (n: Node) => read(n, level + 1)
    switch (node.type) {
      case 'NullLiteral':
        return null
      case 'NumericLiteral':
      case 'BooleanLiteral':
      case 'StringLiteral':
      case 'BigIntLiteral': {
        if (
          node.end! - node.start! > limits.literal ||
          (typeof node.value === 'number' && !Number.isFinite(node.value))
        ) {
          throw new DeclarationError(
            t('Use a short scalar literal.', '短いスカラー値を指定してください。'),
            node,
          )
        }
        return node.type === 'BigIntLiteral' ? BigInt(node.value) : node.value
      }
      case 'UnaryExpression': {
        if (
          node.operator !== '-' ||
          (node.argument.type !== 'NumericLiteral' && node.argument.type !== 'BigIntLiteral')
        )
          break
        const value = descend(node.argument)
        if (typeof value === 'number' || typeof value === 'bigint') return -value
        break
      }
      case 'ObjectExpression': {
        const record: Record<string, unknown> = Object.create(null)
        for (const p of node.properties) {
          if (p.type !== 'ObjectProperty' || p.computed || p.decorators?.length) {
            throw new DeclarationError(
              t(
                'Use named fields without computed keys or spreads.',
                'フィールド名を直接書いてください。展開構文や計算したキーは使えません。',
              ),
              p,
            )
          }
          const key =
            p.key.type === 'Identifier' ? p.key.name : p.key.type === 'StringLiteral' ? p.key.value : null
          if (
            typeof key !== 'string' ||
            !key ||
            unsafe.has(key) ||
            Object.hasOwn(record, key) ||
            key.length > 80
          ) {
            throw new DeclarationError(
              t('Use a distinct, short field name.', '重複しない短いフィールド名を指定してください。'),
              p,
            )
          }
          record[key] = descend(p.value)
        }
        return record
      }
      case 'Identifier': {
        const previous = bindings.get(node.name)
        if (!previous)
          throw new DeclarationError(
            t(`Declare ${node.name} first.`, `${node.name} を先に宣言してください。`),
            node,
          )
        expanded += previous.size
        if (expanded > limits.expanded) throw new DeclarationError(complex, node)
        return previous.value
      }
      case 'CallExpression': {
        if (node.optional || node.typeParameters || node.typeArguments) break
        const callee = node.callee
        let fn: unknown
        let receiver: object | undefined
        if (callee.type === 'Identifier') {
          fn = constructors.get(callee.name)
          if (!fn)
            throw new DeclarationError(
              t(`Unknown builder ${callee.name}().`, `${callee.name}() は使えません。`),
              callee,
            )
          used.add(callee.name)
        } else if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          !callee.optional &&
          callee.object.type !== 'Super' &&
          callee.property.type === 'Identifier' &&
          chain.has(callee.property.name)
        ) {
          const base = descend(callee.object)
          if (!base || typeof base !== 'object' || !products.has(base)) break
          receiver = base
          fn = Reflect.get(base, callee.property.name)
          if (typeof fn !== 'function')
            throw new DeclarationError(
              t(
                `This field does not support .${callee.property.name}().`,
                `この項目には .${callee.property.name}() を使えません。`,
              ),
              callee.property,
            )
        }
        if (typeof fn !== 'function') break
        const args = node.arguments.map((n) => {
          if (n.type === 'SpreadElement') throw new DeclarationError(grammar, n)
          return descend(n)
        })
        try {
          const result: object = Reflect.apply(fn, receiver, args)
          products.add(result)
          return result
        } catch (error) {
          throw new DeclarationError(error instanceof Error ? error.message : grammar, node)
        }
      }
    }
    throw new DeclarationError(grammar, node)
  }

  for (const stmt of tree.body) {
    if (stmt.type === 'EmptyStatement') continue
    if (stmt.type === 'ImportDeclaration') {
      // Imports only document the built-ins. There is no module loader.
      if (!stmt.specifiers.length || stmt.attributes?.length || stmt.assertions?.length) {
        throw new DeclarationError(grammar, stmt)
      }
      for (const spec of stmt.specifiers) {
        const name = spec.local.name
        const typeOnly =
          stmt.importKind === 'type' || (spec.type === 'ImportSpecifier' && spec.importKind === 'type')
        const allowed = typeOnly ? name === 'Infer' || name === 'Input' : constructors.has(name)
        if (
          spec.type !== 'ImportSpecifier' ||
          spec.imported.type !== 'Identifier' ||
          name !== spec.imported.name ||
          !allowed ||
          stmt.source.value !== (name === 'form' ? '@mofustack/forms' : '@mofustack/schema')
        ) {
          throw new DeclarationError(
            t(
              'Only named imports from Mofu Schema or Forms are available.',
              'Mofu Schema と Forms の名前付きインポートだけが使えます。',
            ),
            spec,
          )
        }
      }
      imports.push(stmt)
      continue
    }
    const exported = stmt.type === 'ExportNamedDeclaration'
    const decl = exported ? stmt.declaration : stmt
    if (decl?.type === 'TSTypeAliasDeclaration') {
      aliases.push(decl)
      continue
    }
    if (decl?.type !== 'VariableDeclaration' || decl.kind !== 'const' || decl.declare)
      throw new DeclarationError(grammar, stmt)
    if (!exported) exports.push(decl.start!)
    for (const item of decl.declarations) {
      if (item.id.type !== 'Identifier' || item.id.typeAnnotation || item.definite || !item.init)
        throw new DeclarationError(grammar, item)
      const name = item.id.name
      if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) || constructors.has(name) || unsafe.has(name)) {
        throw new DeclarationError(
          t(
            'Use a distinct model name such as Profile.',
            'Profile のような、他の宣言と異なるモデル名を付けてください。',
          ),
          item,
        )
      }
      if (bindings.size >= limits.declarations) throw new DeclarationError(complex, item)
      const prior = expanded
      const value = read(item.init)
      if (!value || typeof value !== 'object' || !products.has(value)) throw new DeclarationError(grammar, item)
      bindings.set(name, { value, size: expanded - prior, exported })
    }
  }
  if (!bindings.size)
    throw new DeclarationError(
      t(
        'Declare a model with const Profile = object({ … }).',
        'const Profile = object({ … }) でモデルを宣言してください。',
      ),
    )
  // Only support the two aliases shown in the guides. Types never enter the runtime bindings.
  for (const alias of aliases) {
    const ref = alias.typeAnnotation
    const name = ref.type === 'TSTypeReference' && ref.typeName.type === 'Identifier' ? ref.typeName.name : ''
    const args = ref.type === 'TSTypeReference' ? ref.typeParameters?.params : undefined
    const arg = args?.[0]
    if (
      alias.declare ||
      alias.typeParameters ||
      (name !== 'Infer' && name !== 'Input') ||
      alias.id.name.startsWith('$') ||
      args?.length !== 1 ||
      arg?.type !== 'TSTypeQuery' ||
      arg.exprName.type !== 'Identifier' ||
      arg.typeParameters ||
      !bindings.has(arg.exprName.name)
    ) {
      throw new DeclarationError(
        t(
          'Use Infer<typeof Model> or Input<typeof Model> with a declared model.',
          '宣言したモデルに Infer<typeof Model> または Input<typeof Model> を使ってください。',
        ),
        alias,
      )
    }
    helpers.add(name)
  }
  const explicit = [...bindings.values()].some((x) => x.exported)
  const entries = Array.from(bindings).filter(([, x]) => !explicit || x.exported)
  const values = Object.fromEntries(entries.map(([key, v]) => [key, v.value]))
  let clean = source
  for (const n of imports.reverse()) {
    const start = n.start!,
      end = n.end!
    clean = clean.slice(0, start) + clean.slice(start, end).replace(/[^\r\n]/g, ' ') + clean.slice(end)
  }
  const fields = [...used].filter((k) => k !== 'form')
  for (const type of helpers) fields.push('type ' + type)
  const prefix =
    (fields.length ? `import { ${fields.join(', ')} } from '@mofustack/schema'\n` : '') +
    (used.has('form') ? "import { form } from '@mofustack/forms'\n" : '')
  // Use statement boundaries, including multi-line declarations and private helpers.
  let body = clean
  if (!explicit) {
    for (const at of exports.reverse()) body = body.slice(0, at) + 'export ' + body.slice(at)
  }
  const moduleText = prefix + '\n' + body.trim() + '\n'
  return { values, clean, prefix, moduleText }
}
