import { DefinitionError, ValidationError, type Issue, type Result } from '@mofustack/schema'

export type FormStatus = 'idle' | 'editing' | 'invalid' | 'saved'
export interface FieldState<K extends string, T> {
  readonly name: K
  readonly value: T
  readonly isDirty: boolean
  readonly isTouched: boolean
  readonly issues: readonly Issue[]
  /** First issue after touch or a rejected commit. Use issues for immediate feedback. */
  readonly error: Issue | undefined
}

type OptionalKey<D> = { [K in keyof D]-?: Pick<D, K> extends Required<Pick<D, K>> ? never : K }[keyof D] & string

type Review<M> = { value: M; issues?: undefined } | { issues: readonly Issue[] }
interface Baseline<D, M> {
  readonly initial: D
  readonly saved: M | undefined
  readonly fields: readonly string[]
  readonly optional: readonly string[]
  readonly from: (model: M) => D
  readonly validate: (draft: D) => Review<M>
  readonly changes: (before: M, after: M) => readonly (keyof M & string)[]
}

function copy(value: unknown): unknown {
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (Array.isArray(value)) return value.map(copy)
  if (!value || typeof value !== 'object') return value
  const proto: unknown = Object.getPrototypeOf(value)
  if (proto !== null && proto !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]))
}

// Models contain ordinary objects, lists, primitives and byte arrays. No shared buffers or JSON conversions.
export function snapshot<T>(value: T): T { return copy(value) as T }

function sameInput(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    return a instanceof Uint8Array && b instanceof Uint8Array && a.length === b.length && a.every((v, i) => v === b[i])
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameInput(v, b[i]))
  }
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => sameField(a, b, key))
}

function sameField(a: object, b: object, key: string) {
  return Object.hasOwn(a, key) === Object.hasOwn(b, key) && sameInput(Reflect.get(a, key), Reflect.get(b, key))
}

function freezeIssues(issues: readonly Issue[]): readonly Issue[] {
  return Object.freeze(issues.map(issue => Object.freeze({ ...issue, path: Object.freeze([...issue.path]) })))
}

const empty: readonly Issue[] = Object.freeze([])

/** Immutable editing state. Only the changed input is copied on a single-field update. */
export class Editor<D extends object, M extends object> {
  readonly #base: Baseline<D, M>
  readonly #draft: D
  readonly #touched: ReadonlySet<string>
  readonly #external: readonly Issue[]
  readonly status: FormStatus
  #review?: Review<M>
  #changes?: readonly (keyof M & string)[]

  constructor(base: Baseline<D, M>, draft = base.initial, status: FormStatus = 'idle',
              touched: ReadonlySet<string> = new Set(), external = empty) {
    this.#base = base
    this.#draft = draft
    this.#touched = touched
    this.#external = external
    this.status = status
    Object.freeze(this)
  }

  get draft(): Readonly<D> { return snapshot(this.#draft) }
  get saved(): M | undefined { return snapshot(this.#base.saved) }
  /** Raw differences, even while a user is typing '-' or padding a number with zeros. */
  get isDirty(): boolean { return !sameInput(this.#base.initial, this.#draft) }
  get isValid(): boolean { return !this.issues.length }
  get issues(): readonly Issue[] { return this.review().issues ?? empty }

  private review(): Review<M> {
    if (!this.#review) {
      const local = this.#base.validate(this.#draft)
      this.#review = local.issues || this.#external.length
        ? { issues: freezeIssues([...(local.issues ?? empty), ...this.#external]) }
        : local
    }
    return this.#review
  }

  /** A detached, validated candidate for persistence. Reading it does not accept the edit. */
  get result(): Result<M> {
    const review = this.review()
    return review.issues
      ? { success: false, error: new ValidationError(review.issues) }
      : { success: true, data: snapshot(review.value) }
  }

  /** Semantic model differences. Undefined until valid. An omitted optional is still a changed field. */
  get changedFields(): readonly (keyof M & string)[] | undefined {
    const review = this.review()
    if (review.issues) return
    const { changes, saved } = this.#base
    return this.#changes ??= Object.freeze(saved
      ? changes(saved, review.value)
      : Object.keys(review.value) as (keyof M & string)[])
  }

  private check(key: string) {
    if (!this.#base.fields.includes(key)) throw new DefinitionError(`Unknown field "${key}".`)
  }

  field<K extends keyof D & string>(name: K): FieldState<K, D[K]> {
    this.check(name)
    const issues = this.issues.filter(issue => issue.path[0] === name)
    const isTouched = this.#touched.has(name)
    // An absent optional key may have the same name as an inherited method.
    const value = Object.hasOwn(this.#draft, name) ? snapshot(this.#draft[name]) : undefined as D[K]
    return {
      name, isTouched, value, issues,
      isDirty: !sameField(this.#base.initial, this.#draft, name),
      error: isTouched || this.status === 'invalid' ? issues[0] : undefined,
    }
  }

  touch(key: keyof D & string): Editor<D, M> {
    this.check(key)
    if (this.#touched.has(key)) return this
    return new Editor(this.#base, this.#draft, this.status, new Set([...this.#touched, key]), this.#external)
  }

  set<K extends keyof D & string>(key: K, value: Required<D>[NoInfer<K>]): Editor<D, M> {
    this.check(key)
    return new Editor(this.#base, { ...this.#draft, [key]: snapshot(value) }, 'editing', this.#touched)
  }

  /** Omit an optional key. A nullable value, an empty string and an absent property are distinct. */
  unset(key: OptionalKey<D>): Editor<D, M> {
    if (!this.#base.optional.includes(key)) throw new DefinitionError(`Cannot omit "${key}" from this draft.`)
    if (!Object.hasOwn(this.#draft, key)) return this
    const draft = { ...this.#draft }
    delete draft[key]
    return new Editor(this.#base, draft, 'editing', this.#touched)
  }

  /** Update a detached draft, including nested lists and the presence of optional keys. */
  update(edit: (draft: D) => void): Editor<D, M> {
    const draft = snapshot(this.#draft)
    const result: unknown = edit(draft)
    if (result && typeof result === 'object' && 'then' in result) throw new DefinitionError('Use a synchronous draft update.')
    return new Editor(this.#base, snapshot(draft), 'editing', this.#touched)
  }

  /** Attach server or application feedback to this revision only. An edit clears it. */
  report(issues: readonly Issue[], submitted: Editor<D, M> = this): Editor<D, M> {
    if (this.#base !== submitted.#base || this.#draft !== submitted.#draft) return this
    // Reporting finishes the submission. A duplicate callback must stay stale across subsequent edits.
    return new Editor({ ...this.#base }, this.#draft, issues.length ? 'invalid' : 'editing', this.#touched, freezeIssues(issues))
  }

  reset(): Editor<D, M> { return new Editor({ ...this.#base }) }

  /**
   * Accept a valid local edit. For asynchronous writes pass the snapshot used for the write.
   * Newer edits survive, and a response for a reset or superseded baseline has no effect.
   */
  commit(submitted: Editor<D, M> = this): Editor<D, M> {
    if (submitted.#base !== this.#base) return this
    const result = submitted.review()
    if (result.issues) {
      if (this.#draft !== submitted.#draft) return this
      return new Editor(this.#base, this.#draft, 'invalid', new Set(this.#base.fields), this.#external)
    }
    const saved = result.value
    const initial = this.#base.from(saved)
    const base = { ...this.#base, initial, saved }
    if (submitted.#draft === this.#draft) return new Editor(base, initial, 'saved')

    // Normalize only fields untouched since this save started. Do not erase a newer invalid draft.
    const draft = { ...initial }
    const touched = new Set<string>()
    for (const key of this.#base.fields) {
      if (sameField(this.#draft, submitted.#draft, key)) continue
      if (Object.hasOwn(this.#draft, key)) {
        Object.defineProperty(draft, key, { value: Reflect.get(this.#draft, key), enumerable: true, configurable: true, writable: true })
      } else Reflect.deleteProperty(draft, key)
      if (this.#touched.has(key)) touched.add(key)
    }
    return new Editor(base, draft, 'editing', touched)
  }
}
