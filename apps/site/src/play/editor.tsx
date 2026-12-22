import { useEffect, useRef } from 'react'
import { EditorState, Transaction } from '@codemirror/state'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  drawSelection,
  highlightActiveLine,
} from '@codemirror/view'
import {
  syntaxHighlighting,
  bracketMatching,
  HighlightStyle,
  StreamLanguage,
  indentOnInput,
} from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { defaultKeymap, historyKeymap, history } from '@codemirror/commands'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { rust } from '@codemirror/lang-rust'
import { kotlin } from '@codemirror/legacy-modes/mode/clike'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  type CompletionContext,
} from '@codemirror/autocomplete'
import { setDiagnostics } from '@codemirror/lint'
import { builders, methods, limits } from './syntax'
import type { Diagnosis } from './engine'

const style = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], class: 'tok-key' },
  { tag: [tags.className, tags.typeName, tags.number, tags.bool, tags.null], class: 'tok-number' },
  { tag: [tags.propertyName, tags.definition(tags.variableName)], class: 'tok-name' },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.standard(tags.variableName)],
    class: 'tok-fn',
  },
  { tag: [tags.string, tags.regexp], class: 'tok-str' },
  { tag: tags.comment, class: 'tok-comment' },
])
const languages = {
  ts: () => javascript({ typescript: true }),
  json,
  rust,
  swift: () => StreamLanguage.define(swift),
  kotlin: () => StreamLanguage.define(kotlin),
  cargo: () => StreamLanguage.define(toml),
}

const details: Record<string, string> = {
  decimal: 'precision, scale',
  object: 'fields',
  array: 'schema',
  enumOf: '…values',
  variant: 'tag, cases',
  form: 'model, …keys',
  emoji: 'options?',
  brand: 'name',
  compare: 'field, operator, other',
  min: 'limit',
  max: 'limit',
  length: 'size',
  default: 'value',
  extend: 'fields',
  pick: '…keys',
  omit: '…keys',
  startsWith: 'text',
  endsWith: 'text',
  includes: 'text',
}

function declarations(context: CompletionContext) {
  const method = context.matchBefore(/\.\w*/)
  const word = context.matchBefore(/\w+/)
  if (!method && !word && !context.explicit) return null
  const options = (method ? methods : builders).map((label) => ({
    label,
    detail: '(' + (details[label] ?? '') + ')',
    type: method ? 'method' : 'function',
    apply(view: EditorView, _item: unknown, from: number, to: number) {
      const call = view.state.sliceDoc(to, to + 1) === '(' ? label : label + '()'
      const anchor = from + call.length - (details[label] && call.endsWith(')') ? 1 : 0)
      view.dispatch({ changes: { from, to, insert: call }, selection: { anchor }, userEvent: 'input.complete' })
    },
  }))
  return { from: method ? method.from + 1 : (word?.from ?? context.pos), options, validFor: /^\w*$/ }
}

interface Props {
  value: string
  lang: keyof typeof languages
  label: string
  change?: (next: string) => void
  error?: Diagnosis
  wrap?: boolean
}

export default function Editor({ value, lang, label, change, error, wrap = false }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const onChange = useRef(change)
  const latest = useRef(value)
  onChange.current = change
  latest.current = value
  const editable = Boolean(change)
  useEffect(() => {
    const editor = new EditorView({
      doc: latest.current,
      parent: host.current!,
      extensions: [
        lineNumbers(),
        drawSelection(),
        highlightSelectionMatches(),
        EditorState.tabSize.of(2),
        syntaxHighlighting(style),
        languages[lang](),
        EditorView.contentAttributes.of({
          'aria-label': label,
          'aria-multiline': 'true',
          role: 'textbox',
          spellcheck: 'false',
          autocapitalize: 'off',
          ...(editable ? {} : { 'aria-readonly': 'true', tabindex: '0' }),
        }),
        wrap ? EditorView.lineWrapping : [],
        editable
          ? [
              bracketMatching(),
              indentOnInput(),
              history(),
              highlightActiveLine(),
              highlightActiveLineGutter(),
              closeBrackets(),
              lang === 'ts' ? autocompletion({ override: [declarations], activateOnTypingDelay: 135 }) : [],
              EditorState.transactionFilter.of((tr) =>
                tr.docChanged && tr.newDoc.length > (lang === 'ts' ? limits.source : limits.input) * 2
                  ? []
                  : tr,
              ),
              EditorView.updateListener.of((update) => {
                if (
                  update.docChanged &&
                  update.transactions.some((tr) => tr.annotation(Transaction.addToHistory) !== false)
                )
                  onChange.current?.(update.state.doc.toString())
              }),
            ]
          : [EditorState.readOnly.of(true), EditorView.editable.of(false)],
        keymap.of([
          ...completionKeymap,
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
      ],
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
  }, [editable, label, lang, wrap])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
        annotations: Transaction.addToHistory.of(false),
      })
      editor.scrollDOM.scrollTop = 0
      editor.scrollDOM.scrollLeft = 0
    }
  }, [value])
  useEffect(() => {
    const ed = view.current
    if (!ed || !editable || lang !== 'ts') return
    const loc = error?.line ? ed.state.doc.line(Math.min(error.line, ed.state.doc.lines)) : null
    ed.dispatch(
      setDiagnostics(
        ed.state,
        loc && error
          ? [
              {
                from: Math.min(loc.to, loc.from + error.column - 1),
                to: loc.to,
                severity: 'error',
                message: error.message,
              },
            ]
          : [],
      ),
    )
  }, [error, editable, lang])
  return <div ref={host} className="code-editor" />
}
