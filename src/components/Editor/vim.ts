import CodeMirror, { Editor } from 'codemirror'
import 'codemirror/keymap/vim'

export interface VimModeEvent {
  mode: 'normal' | 'insert' | 'visual' | 'replace'
  subMode?: 'linewise' | 'blockwise' | ''
}

interface ExternalRegister {
  linewise: boolean
  blockwise: boolean
  setText(text: string, linewise?: boolean, blockwise?: boolean): void
  pushText(text: string, linewise?: boolean): void
  clear(): void
  toString(): string
}

interface VimApi {
  defineRegister(name: string, register: ExternalRegister): void
  exitInsertMode(editor: Editor): void
  exitVisualMode(editor: Editor): void
}

// The Vim addon exposes this API, which the locked CodeMirror type definitions
// do not fully describe.
export const Vim = (CodeMirror as unknown as { Vim: VimApi }).Vim

const normalize = (text: string) => text.replace(/\r\n?/g, '\n')

if (window.ipcApi) {
  // '+' and '*' are aliases for the desktop system clipboard. Keep Vim's
  // line/block metadata while the clipboard still contains our own text.
  let lastText: string | undefined
  const register: ExternalRegister = {
    linewise: false,
    blockwise: false,
    setText(text, linewise = false, blockwise = false) {
      const value = normalize(text)
      if (window.ipcApi?.clipboard.writeText(value)) {
        lastText = value
        this.linewise = linewise
        this.blockwise = blockwise
      }
    },
    pushText(text, linewise = false) {
      const current = this.toString()
      this.setText(current + text, this.linewise || linewise, false)
    },
    clear() {
      this.setText('')
    },
    toString() {
      const value = normalize(window.ipcApi?.clipboard.readText() || '')
      if (value !== lastText) {
        this.linewise = value.endsWith('\n')
        this.blockwise = false
        lastText = value
      }
      return value
    }
  }
  Vim.defineRegister('+', register)
  Vim.defineRegister('*', register)

  // CodeMirror's built-in :w / :write dispatches commands.save.
  // CommandActions in @types/codemirror 0.0.102 omits this runtime extension.
  Object.assign(CodeMirror.commands, {
    save: () => window.ipcApi?.send.saveDocument()
  })
}

export const vimModeLabel = (event: VimModeEvent): string => {
  if (event.mode === 'visual') {
    if (event.subMode === 'linewise') return 'VISUAL LINE'
    if (event.subMode === 'blockwise') return 'VISUAL BLOCK'
  }
  return event.mode.toUpperCase()
}
