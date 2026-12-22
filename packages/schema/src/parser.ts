import { DefinitionError } from './rules.js'
import type { Issue } from './messages.js'
import { ValidationError, type Result, type StandardResult } from './validate.js'

interface Standard<T, I> {
  readonly version: 1
  readonly vendor: 'mofu'
  readonly types?: { readonly input: I; readonly output: T }
  readonly validate: (input: unknown) => StandardResult<T>
}

export type Input<S extends Parser<unknown>> = NonNullable<S['~standard']['types']>['input']
export type Infer<S extends Parser<unknown>> = NonNullable<S['~standard']['types']>['output']

export interface Refinement {
  readonly code: `app.${string}`
  readonly message: string
  readonly path?: readonly (string | number)[]
}

/** Any parser implements Standard Schema. Only portable schemas can be composed and exported. */
export class Parser<T, I = T> {
  readonly '~standard': Standard<T, I>

  constructor(run: (input: unknown) => StandardResult<T>) {
    this['~standard'] = Object.freeze({ version: 1, vendor: 'mofu', validate: run })
    if (new.target === Parser) Object.freeze(this)
  }

  /** Return the checked value, or throw a ValidationError containing all issues. */
  parse(input: unknown): T {
    const result = this['~standard'].validate(input)
    if (result.issues) throw new ValidationError(result.issues)
    return result.value
  }

  safeParse(input: unknown): Result<T> {
    const result = this['~standard'].validate(input)
    return result.issues
      ? { success: false, error: new ValidationError(result.issues) }
      : { success: true, data: result.value }
  }

  /** Check input without constructing a thrown error. Success yields an empty array. */
  validate(input: unknown): readonly Issue[] {
    return this['~standard'].validate(input).issues ?? []
  }

  /** Host-only predicate applied to successful output. This parser cannot be exported to IR. */
  refine(test: (value: T) => boolean, issue: Refinement): Parser<T, I> {
    if (arguments.length !== 2 || typeof test !== 'function' || typeof issue?.code !== 'string'
        || !issue.code.startsWith('app.') || issue.code.length <= 4 || typeof issue.message !== 'string' || !issue.message) {
      throw new DefinitionError('refine() needs a predicate, an app.* code and a message.')
    }
    if (issue.path !== undefined && (!Array.isArray(issue.path) || issue.path.some(part =>
      typeof part !== 'string' && !(typeof part === 'number' && Number.isSafeInteger(part) && part >= 0)))) {
      throw new DefinitionError('refine() expects a path of field names or nonnegative array indices.')
    }
    const failure = Object.freeze({ ...issue, path: Object.freeze([...(issue.path ?? [])]) })
    return new Parser(input => {
      const result = this['~standard'].validate(input)
      if (result.issues) return result
      const passed = test(result.value)
      if (typeof passed !== 'boolean') throw new DefinitionError('refine() requires a synchronous boolean predicate.')
      return passed ? result : { issues: [failure] }
    })
  }
}


export class FieldParser<T, I = T, K extends string = string> extends Parser<T, I> {
  readonly name: K

  constructor(name: K, run: (input: unknown) => StandardResult<T>) {
    super(run)
    this.name = name
    Object.freeze(this)
  }

  /** Address a local check to this field without repeating its name. */
  issue(code: Refinement['code'], message: string): Refinement & Issue {
    return { path: [this.name], code, message }
  }

  /** Include nested issues and comparisons addressed to this field. */
  issuesIn(issues: readonly Issue[]) {
    return issues.filter(issue => issue.path[0] === this.name)
  }
}
