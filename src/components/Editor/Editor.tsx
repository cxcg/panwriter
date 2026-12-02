import { useLayoutEffect, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { findNext, findPrevious, openSearchPanel } from '@codemirror/search'

import { AppState } from '../../appState/AppState'
import { Action } from '../../appState/Action'
import { registerScrollEditor, refreshEditor, invalidateScrollMaps } from '../../renderPreview/scrolling'
import { createEditorConfiguration, EditorConfiguration, externalDocumentSync,
  setVimEnabled, setLineNumbers, syncExternalDocument, wrapSelection } from './editorConfig'
import { getCM, installDesktopVim, inVimInsertMode, VimModeEvent, leaveVim } from './vim'
import { vimModeLabel } from './editorHelpers'
import './Editor.css'

interface Props {
  state: AppState
  dispatch: React.Dispatch<Action>
}

const reportShortcutContext = (view: EditorView, visible = true) =>
  window.ipcApi?.send.editorShortcutContext(visible && !!getCM(view) && view.hasFocus, inVimInsertMode(view))

export const Editor = ({ state, dispatch }: Props) => {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const configRef = useRef<EditorConfiguration | null>(null)
  const initialMd = useRef(state.doc.md)
  const [mode, setMode] = useState('NORMAL')
  const [position, setPosition] = useState({ line: 1, column: 1 })

  useLayoutEffect(() => {
    if (!host.current) return
    const api = window.ipcApi
    if (api) installDesktopVim({
      readText: () => api.clipboard.readText(),
      writeText: value => api.clipboard.writeText(value),
      save: () => api.send.saveDocument()
    })
    const config = createEditorConfiguration()
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initialMd.current,
        extensions: [...config.extensions, EditorView.updateListener.of(update => {
          if (update.docChanged && update.transactions.some(tr => tr.docChanged && !tr.annotation(externalDocumentSync))) {
            dispatch({ type: 'setMdAndRender', md: update.state.doc.toString() })
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head
            const line = update.state.doc.lineAt(head)
            setPosition({ line: line.number, column: head - line.from + 1 })
          }
          if (update.docChanged || update.geometryChanged || update.heightChanged) invalidateScrollMaps()
          if (update.focusChanged) reportShortcutContext(update.view)
        })]
      })
    })
    viewRef.current = view
    configRef.current = config
    const unregister = registerScrollEditor(view)
    const subscriptions = api ? [
      api.on.find(() => openSearchPanel(view)),
      api.on.findNext(() => findNext(view)),
      api.on.findPrevious(() => findPrevious(view)),
      api.on.addBold(() => wrapSelection(view, '**')),
      api.on.addItalic(() => wrapSelection(view, '_')),
      api.on.addStrikethrough(() => wrapSelection(view, '~~'))
    ] : []
    view.focus()
    return () => {
      subscriptions.forEach(unsubscribe => unsubscribe())
      unregister()
      leaveVim(view)
      view.destroy()
      viewRef.current = null
      configRef.current = null
      api?.send.editorShortcutContext(false, false)
    }
  }, [dispatch])

  useLayoutEffect(() => {
    if (viewRef.current && configRef.current) {
      syncExternalDocument(viewRef.current, configRef.current, state.doc.md, state.doc.fileDirty)
    }
  }, [state.doc.md, state.doc.fileDirty])

  useLayoutEffect(() => {
    const view = viewRef.current
    const config = configRef.current
    if (!view || !config) return
    setVimEnabled(view, config, state.settings.vimMode)
    const cm = getCM(view)
    const onMode = (event: VimModeEvent) => {
      setMode(vimModeLabel(event))
      reportShortcutContext(view)
    }
    setMode('NORMAL')
    cm?.on('vim-mode-change', onMode)
    reportShortcutContext(view)
    return () => { cm?.off('vim-mode-change', onMode) }
  }, [state.settings.vimMode])

  useLayoutEffect(() => {
    const view = viewRef.current
    if (!view || !configRef.current) return
    setLineNumbers(view, configRef.current, state.settings.showLineNumbers)
    invalidateScrollMaps()
  }, [state.settings.showLineNumbers])

  useLayoutEffect(() => {
    const view = viewRef.current
    const visible = state.split !== 'onlyPreview' && !state.metaEditorOpen
    if (view) reportShortcutContext(view, visible)
    if (!visible) return
    const frame = requestAnimationFrame(refreshEditor)
    return () => cancelAnimationFrame(frame)
  }, [state.settings.showLineNumbers, state.settings.vimMode, state.split, state.metaEditorOpen])

  return (
    <div className='source-editor'>
      <div ref={host} className='source-editor-host' />
      {state.settings.vimMode && (
        <div className='vim-status'>
          <span aria-live='polite'>{mode}</span>
          <span className='vim-position'>Ln {position.line}, Col {position.column}</span>
        </div>
      )}
    </div>
  )
}
