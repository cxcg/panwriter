import { Annotation, Compartment, EditorSelection, EditorState, Extension, Transaction } from '@codemirror/state'
import { Decoration, DecorationSet, drawSelection, EditorView, keymap, lineNumbers,
  ViewPlugin, ViewUpdate } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { insertNewlineContinueMarkup, deleteMarkupBackward } from '@codemirror/lang-markdown'
import { search, searchKeymap } from '@codemirror/search'
import { getCM, inVimInsertMode, leaveVim, vim } from './vim'
import { sourceLanguage, sourceHighlighting } from './language'
import { hangingIndent } from './editorHelpers'
import { Prec } from '@codemirror/state'

export const externalDocumentSync = Annotation.define<boolean>()

// Line decorations only for rendered ranges; logical lines are unchanged.
// 'ch' uses the actual monospace font rather than measuring a hidden editor.
const hangingDecorations = (view: EditorView): DecorationSet => {
  const ranges = []
  let previousLine = -1
  for (const visible of view.visibleRanges) {
    for (let pos = visible.from; pos <= visible.to;) {
      const line = view.state.doc.lineAt(pos)
      if (line.number !== previousLine) {
        previousLine = line.number
        const indent = hangingIndent(line.text, view.state.tabSize)
        if (indent) {
          ranges.push(Decoration.line({ attributes: {
            style: 'padding-left:calc(2px + ' + indent + 'ch);text-indent:-' + indent + 'ch'
          }}).range(line.from))
        }
      }
      if (line.to >= visible.to) break
      pos = line.to + 1
    }
  }
  return Decoration.set(ranges, true)
}

const hangingLines = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = hangingDecorations(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.geometryChanged) {
      this.decorations = hangingDecorations(update.view)
    }
  }
}, { decorations: plugin => plugin.decorations })

const allowsTextEditing = (view: EditorView) => !getCM(view) || inVimInsertMode(view)

export interface EditorConfiguration {
  vimSlot: Compartment
  lineNumberSlot: Compartment
  historySlot: Compartment
  extensions: Extension[]
}

export const createEditorConfiguration = (): EditorConfiguration => {
  const vimSlot = new Compartment()
  const lineNumberSlot = new Compartment()
  const historySlot = new Compartment()
  return {
    vimSlot, lineNumberSlot, historySlot,
    extensions: [
      // The Vim DOM handlers must precede editing keymaps.
      vimSlot.of([]),
      lineNumberSlot.of([]),
      historySlot.of(history()),
      EditorState.allowMultipleSelections.of(true),
      EditorState.tabSize.of(4),
      indentUnit.of('    '),
      sourceLanguage(),
      sourceHighlighting,
      drawSelection(),
      EditorView.lineWrapping,
      hangingLines,
      search({ top: false }),
      Prec.high(keymap.of([
        { key: 'Enter', run: view => allowsTextEditing(view) && insertNewlineContinueMarkup(view) },
        { key: 'Backspace', run: view => allowsTextEditing(view) && deleteMarkupBackward(view) },
        { key: 'Tab', run: view => allowsTextEditing(view) && indentMore(view) },
        { key: 'Shift-Tab', run: view => allowsTextEditing(view) && indentLess(view) }
      ])),
      keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
      EditorView.contentAttributes.of({ 'aria-label': 'Markdown source', spellcheck: 'false' })
    ]
  }
}

export const setVimEnabled = (view: EditorView, config: EditorConfiguration, enabled: boolean) => {
  if (!!getCM(view) === enabled) return
  if (!enabled) leaveVim(view)
  view.dispatch({ effects: config.vimSlot.reconfigure(enabled ? vim() : []) })
}

export const setLineNumbers = (view: EditorView, config: EditorConfiguration, enabled: boolean) => {
  view.dispatch({ effects: config.lineNumberSlot.reconfigure(enabled ? lineNumbers() : []) })
}

export const syncExternalDocument = (view: EditorView, config: EditorConfiguration, md: string, dirty: boolean) => {
  const normalized = md.replace(/\r\n?/g, '\n')
  if (view.state.doc.toString() === normalized) return
  // Opening a saved file is not a user edit and must not be undoable.
  // Metadata edits, on the other hand, should remain in the undo history.
  if (!dirty) view.dispatch({ effects: config.historySlot.reconfigure([]) })
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: normalized },
    ...(dirty ? {} : { selection: EditorSelection.cursor(0), scrollIntoView: true }),
    annotations: [externalDocumentSync.of(true), Transaction.addToHistory.of(dirty)]
  })
  if (!dirty) view.dispatch({ effects: config.historySlot.reconfigure(history()) })
}

export const wrapSelection = (view: EditorView, prefix: string, suffix = prefix) => {
  const change = view.state.changeByRange(range => {
    const text = view.state.sliceDoc(range.from, range.to)
    const insert = prefix + text + suffix
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(range.from + (range.empty ? prefix.length : insert.length))
    }
  })
  view.dispatch({ ...change, userEvent: 'input' })
}
