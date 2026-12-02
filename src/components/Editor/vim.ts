import { Vim, getCM, vim } from '@replit/codemirror-vim'
import { EditorView } from '@codemirror/view'
import { createClipboardRegister } from './editorHelpers'

export { Vim, getCM, vim }

export interface VimModeEvent {
  mode: 'normal' | 'insert' | 'visual' | 'replace'
  subMode?: 'linewise' | 'blockwise' | ''
}

interface DesktopVimHooks {
  readText(): string
  writeText(value: string): boolean
  save(): void
}

let desktopHooks: DesktopVimHooks | undefined
let installed = false

export const installDesktopVim = (hooks: DesktopVimHooks) => {
  desktopHooks = hooks
  if (installed) return

  // 6.4.0 already defines '+' and handles it with navigator.clipboard.
  // Use a separate external register and map the explicit register prefix
  // in normal/visual mode to the synchronous Electron clipboard instead.
  // Do not redefine '+' or replace the browser's global Clipboard API.
  const register = createClipboardRegister({
    readText: () => desktopHooks?.readText() || '',
    writeText: value => desktopHooks?.writeText(value) || false
  })
  Vim.defineRegister('*', register as unknown as Parameters<typeof Vim.defineRegister>[1])
  Vim.map('"+', '"*', 'normal')
  Vim.map('"+', '"*', 'visual')
  Vim.defineEx('write', 'w', (_cm, params) => {
    if (params.argString?.trim()) {
      window.alert('Use File > Save As to save to another path.')
      return
    }
    desktopHooks?.save()
  })
  installed = true
}

export const inVimInsertMode = (view: EditorView): boolean =>
  !!getCM(view)?.state.vim?.insertMode

export const leaveVim = (view: EditorView) => {
  const cm = getCM(view)
  if (!cm?.state.vim) return
  // The addon installs additional change handlers in Insert and Visual.
  // Exit these modes before the compartment destroys the adapter.
  if (cm.state.vim.insertMode) {
    Vim.exitInsertMode(cm as Parameters<typeof Vim.exitInsertMode>[0], true)
  } else if (cm.state.vim.visualMode) {
    Vim.exitVisualMode(cm as Parameters<typeof Vim.exitVisualMode>[0])
  }
}
