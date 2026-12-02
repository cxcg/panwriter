import { EditorState, EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { undo, redo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { insertNewlineContinueMarkup } from '@codemirror/lang-markdown'
import { findNext, SearchQuery, setSearchQuery } from '@codemirror/search'
import { createEditorConfiguration, externalDocumentSync, setLineNumbers,
  setVimEnabled, syncExternalDocument, wrapSelection } from './editorConfig'
import { Vim, getCM, installDesktopVim } from './vim'

// jsdom has no layout engine. These are DOM-test shims only, not a substitute
// for running the Windows GUI or testing real IME composition.
const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 })
beforeAll(() => {
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => []
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = rect
})

let view, config, parent, userChanges
const open = (doc = '') => {
  parent = document.createElement('div')
  document.body.appendChild(parent)
  config = createEditorConfiguration()
  userChanges = 0
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [...config.extensions, EditorView.updateListener.of(update => {
        if (update.transactions.some(tr => tr.docChanged && !tr.annotation(externalDocumentSync))) userChanges++
      })]
    })
  })
  return view
}

afterEach(() => {
  if (view && getCM(view)) setVimEnabled(view, config, false)
  view?.destroy()
  parent?.remove()
  view = undefined
  parent = undefined
})

const keys = (...sequence) => {
  const cm = getCM(view)
  for (const key of sequence) Vim.handleKey(cm, key, 'user')
}

test('Vim and logical line numbers can be toggled independently without changing text', () => {
  open('one\ntwo\nthree')
  expect(getCM(view)).toBeNull()
  expect(view.dom.querySelector('.cm-lineNumbers')).toBeNull()
  setLineNumbers(view, config, true)
  expect(view.dom.querySelector('.cm-lineNumbers')).not.toBeNull()
  setVimEnabled(view, config, true)
  expect(getCM(view)).not.toBeNull()
  setLineNumbers(view, config, false)
  expect(view.dom.querySelector('.cm-lineNumbers')).toBeNull()
  expect(getCM(view)).not.toBeNull()
  setVimEnabled(view, config, false)
  expect(getCM(view)).toBeNull()
  expect(view.state.doc.toString()).toBe('one\ntwo\nthree')
  expect(userChanges).toBe(0)
})

test('Vim delete, undo, redo, insert mode and disabling from insert preserve editor state', () => {
  open('alpha\nbeta\ngamma')
  setVimEnabled(view, config, true)
  keys('d', 'd')
  expect(view.state.doc.toString()).toBe('beta\ngamma')
  keys('u')
  expect(view.state.doc.toString()).toBe('alpha\nbeta\ngamma')
  keys('<C-r>')
  expect(view.state.doc.toString()).toBe('beta\ngamma')
  keys('i')
  expect(getCM(view).state.vim.insertMode).toBe(true)
  view.dispatch({ changes: { from: 0, insert: '中文' }, selection: EditorSelection.cursor(2), userEvent: 'input.type' })
  setLineNumbers(view, config, true)
  expect(getCM(view).state.vim.insertMode).toBe(true)
  setVimEnabled(view, config, false)
  expect(getCM(view)).toBeNull()
  expect(view.state.doc.toString()).toBe('中文beta\ngamma')
  setVimEnabled(view, config, true)
  expect(getCM(view).state.vim.insertMode).toBe(false)
})

test('visual line and block mode use the Vim extension', () => {
  open('abc\ndef\nxyz')
  setVimEnabled(view, config, true)
  keys('V', 'j')
  expect(getCM(view).state.vim.visualLine).toBe(true)
  expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toContain('def')
  keys('<Esc>', 'g', 'g', '<C-v>', 'j')
  expect(getCM(view).state.vim.visualBlock).toBe(true)
  expect(view.state.selection.ranges.length).toBeGreaterThan(1)
  keys('<Esc>')
})

test('system clipboard prefix alias and :w dispatch use desktop hooks', () => {
  let clipboard = ''
  const save = jest.fn()
  installDesktopVim({
    readText: () => clipboard,
    writeText: text => { clipboard = text; return true },
    save
  })
  open('alpha\nbeta')
  setVimEnabled(view, config, true)
  keys('"', '+', 'y', 'y')
  expect(clipboard).toBe('alpha\n')
  keys('G', '"', '+', 'p')
  expect(view.state.doc.toString()).toBe('alpha\nbeta\nalpha')
  Vim.handleEx(getCM(view), 'write')
  expect(save).toHaveBeenCalledTimes(1)
})

test('document loading does not dirty the file or leak undo history; metadata edits are undoable', () => {
  open('old')
  view.dispatch({ changes: { from: 3, insert: ' edit' }, userEvent: 'input.type' })
  expect(userChanges).toBe(1)
  syncExternalDocument(view, config, 'new\r\nfile', false)
  expect(view.state.doc.toString()).toBe('new\nfile')
  expect(userChanges).toBe(1)
  expect(undo(view)).toBe(false)
  syncExternalDocument(view, config, '---\ntitle: test\n---\nnew\nfile', true)
  expect(userChanges).toBe(1)
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe('new\nfile')
  expect(redo(view)).toBe(true)
})

test('Markdown list continuation, selection formatting, search and YAML front matter', () => {
  open('- item')
  view.dispatch({ selection: EditorSelection.cursor(6) })
  expect(insertNewlineContinueMarkup(view)).toBe(true)
  expect(view.state.doc.toString()).toBe('- item\n- ')
  view.dispatch({ selection: EditorSelection.range(2, 6) })
  wrapSelection(view, '**')
  expect(view.state.doc.toString()).toBe('- **item**\n- ')
  view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'item' })), selection: EditorSelection.cursor(0) })
  expect(findNext(view)).toBe(true)
  expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('item')
  syncExternalDocument(view, config, '---\ntitle: Test\n---\n\n# Body\n\n---\n', false)
  const tree = ensureSyntaxTree(view.state, view.state.doc.length, 1000)
  expect(tree).not.toBeNull()
  expect(tree.toString()).toContain('FrontMatter')
  expect(tree.toString()).toContain('ATXHeading1')
  expect(tree.toString()).toContain('HorizontalRule')
})
