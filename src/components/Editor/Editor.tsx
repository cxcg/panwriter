import { useLayoutEffect, useRef, useState } from 'react'
import CodeMirror, { countColumn, Editor as CMEditor, EditorConfiguration } from 'codemirror'
import 'codemirror/addon/dialog/dialog'
import 'codemirror/addon/search/search'
import 'codemirror/addon/search/searchcursor'
import 'codemirror/addon/search/jump-to-line'
import 'codemirror/addon/mode/overlay'
import 'codemirror/mode/markdown/markdown'
import 'codemirror/mode/yaml/yaml'
import 'codemirror/mode/yaml-frontmatter/yaml-frontmatter'
import 'codemirror/addon/edit/continuelist'
import { Vim, VimModeEvent, vimModeLabel } from './vim'

import { AppState } from '../../appState/AppState'
import { Action }   from '../../appState/Action'
import { registerScrollEditor, refreshEditor, scrollPreview } from '../../renderPreview/scrolling'

import './Editor.css'

interface Props {
  state: AppState;
  dispatch: React.Dispatch<Action>;
}

const markdownKeys = {
  Enter: 'newlineAndIndentContinueMarkdownList',
  Tab: 'indentMore',
  'Shift-Tab': 'indentLess'
}

const codeMirrorOptions: EditorConfiguration = {
  mode: { name: 'yaml-frontmatter', base: 'markdown' },
  theme: 'paper',
  indentUnit: 4,
  tabSize: 4,
  lineNumbers: false,
  lineWrapping: true,
  autofocus: true,
  extraKeys: markdownKeys
}

interface VimEvents {
  on(event: 'vim-mode-change', callback: (event: VimModeEvent) => void): void
  off(event: 'vim-mode-change', callback: (event: VimModeEvent) => void): void
}

const isInsertMode = (event: VimModeEvent) => event.mode === 'insert' || event.mode === 'replace'

const leaveVim = (editor: CMEditor, event: VimModeEvent) => {
  // Leaving an insert/replace keymap directly would leave the addon's
  // change and keydown listeners installed. Exit the mode first.
  if (isInsertMode(event)) Vim.exitInsertMode(editor)
  else if (event.mode === 'visual') Vim.exitVisualMode(editor)
  editor.setOption('keyMap', 'default')
  editor.setOption('extraKeys', markdownKeys)
  editor.toggleOverwrite(false)
}

export const Editor = ({ state, dispatch }: Props) => {
  const host = useRef<HTMLDivElement>(null)
  const editorRef = useRef<CMEditor | null>(null)
  const initialMd = useRef(state.doc.md)
  const syncingDocument = useRef(false)
  const vimEnabled = useRef(false)
  const modeRef = useRef<VimModeEvent>({ mode: 'normal' })
  const [mode, setMode] = useState('NORMAL')
  const [position, setPosition] = useState({ line: 1, column: 1 })

  // Use the existing CodeMirror engine directly. The Controlled wrapper
  // cancels/replays beforeChange operations, which interferes with Vim
  // operators, undo and multi-change commands. Native changes are committed
  // first and then mirrored into AppState; external document changes are
  // synchronized separately without marking the file dirty.
  useLayoutEffect(() => {
    if (!host.current) return
    const editor = CodeMirror(host.current, { ...codeMirrorOptions, value: initialMd.current })
    editorRef.current = editor
    const events = editor as unknown as VimEvents
    const updateContext = () => window.ipcApi?.send.editorShortcutContext(
      vimEnabled.current && editor.hasFocus(), isInsertMode(modeRef.current)
    )
    const onModeChange = (event: VimModeEvent) => {
      modeRef.current = event
      setMode(vimModeLabel(event))
      // Markdown list continuation and indentation are only applicable
      // in normal non-Vim editing and Vim's insert/replace modes.
      editor.setOption('extraKeys', isInsertMode(event) ? markdownKeys : {})
      updateContext()
    }
    const onChanges = () => {
      if (!syncingDocument.current) dispatch({ type: 'setMdAndRender', md: editor.getValue() })
    }
    const onCursor = () => {
      const cursor = editor.getCursor()
      setPosition({ line: cursor.line + 1, column: cursor.ch + 1 })
    }

    events.on('vim-mode-change', onModeChange)
    editor.on('changes', onChanges)
    editor.on('cursorActivity', onCursor)
    editor.on('focus', updateContext)
    editor.on('blur', updateContext)
    editor.on('scroll', scrollPreview)
    const cleanup = onEditorDidMount(editor)
    onCursor()

    return () => {
      editor.off('changes', onChanges)
      editor.off('cursorActivity', onCursor)
      editor.off('focus', updateContext)
      editor.off('blur', updateContext)
      editor.off('scroll', scrollPreview)
      events.off('vim-mode-change', onModeChange)
      if (vimEnabled.current) leaveVim(editor, modeRef.current)
      vimEnabled.current = false
      window.ipcApi?.send.editorShortcutContext(false, false)
      cleanup()
      editor.getWrapperElement().remove()
      editorRef.current = null
    }
  }, [dispatch])

  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor || editor.getValue() === state.doc.md) return
    syncingDocument.current = true
    try {
      editor.setValue(state.doc.md)
      if (!state.doc.fileDirty) editor.clearHistory()
    } finally {
      syncingDocument.current = false
    }
  }, [state.doc.md, state.doc.fileDirty])

  // Do not pass a keyMap option on every React render: Vim switches to
  // vim-insert/vim-replace internally, and resetting it interrupts typing.
  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor || vimEnabled.current === state.settings.vimMode) return
    if (state.settings.vimMode) {
      vimEnabled.current = true
      modeRef.current = { mode: 'normal' }
      editor.setOption('extraKeys', {})
      editor.setOption('keyMap', 'vim')
      setMode('NORMAL')
    } else {
      vimEnabled.current = false
      leaveVim(editor, modeRef.current)
      modeRef.current = { mode: 'normal' }
    }
    window.ipcApi?.send.editorShortcutContext(vimEnabled.current && editor.hasFocus(), false)
  }, [state.settings.vimMode])

  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.setOption('lineNumbers', state.settings.showLineNumbers)
    // A changed gutter width can rewrap Markdown lines. Refresh after the
    // layout settles, and invalidate both preview scroll maps.
    if (state.split !== 'onlyPreview' && !state.metaEditorOpen) {
      const frame = requestAnimationFrame(refreshEditor)
      return () => cancelAnimationFrame(frame)
    }
  }, [state.settings.showLineNumbers, state.split, state.metaEditorOpen])

  return (
    <div className='react-codemirror2 source-editor'>
      <div ref={host} />
      {state.settings.vimMode && (
        <div className='vim-status'>
          <span aria-live='polite'>{mode}</span>
          <span className='vim-position'>Ln {position.line}, Col {position.column}</span>
        </div>
      )}
    </div>
  )
}

const onEditorDidMount = (editor: CMEditor) => {
  editor.focus();

  // adapted from https://codemirror.net/demo/indentwrap.html
  const charWidth = editor.defaultCharWidth()
  const basePadding = 4
  // matches markdown list `-`, `+`, `*`, `1.`, `1)` and blockquote `>` markers:
  // eslint-disable-next-line no-useless-escape
  const listRe = /^(([-|\+|\*|\>]|\d+[\.|\)])\s+)(.*)/

  editor.on('renderLine', (cm, line, elt) => {
    const txt = line.text
    const matches = txt.trim().match(listRe)
    if (matches && matches[1]) {
      const extraIndent = matches[1].length
      const columnCount = countColumn(txt, null, cm.getOption('tabSize') || 4)
      const off = (columnCount + extraIndent) * charWidth
      elt.style.textIndent = '-' + off + 'px';
      elt.style.paddingLeft = (basePadding + off) + 'px';
    }
  });
  editor.refresh();

  registerScrollEditor(editor);

  const replaceSelection = (fn: (s: string) => string) =>
    editor.replaceSelection(fn(editor.getSelection()))

  const api = window.ipcApi
  const subscriptions = api ? [
    api.on.find(() => editor.execCommand('findPersistent')),
    api.on.findNext(() => editor.execCommand('findPersistentNext')),
    api.on.findPrevious(() => editor.execCommand('findPersistentPrev')),
    api.on.addBold(() => replaceSelection(s => ['**', s, '**'].join(''))),
    api.on.addItalic(() => replaceSelection(s => ['_', s, '_'].join(''))),
    api.on.addStrikethrough(() => replaceSelection(s => ['~~', s, '~~'].join('')))
  ] : []

  return () => subscriptions.forEach(unsubscribe => unsubscribe())
}
