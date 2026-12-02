/** Count the Markdown marker width in monospace columns, including tabs. */
export function hangingIndent(text, tabSize = 4) {
  const match = /^([ \t]*(?:[-+*>]|\d+[.)])[ \t]+)/.exec(text)
  if (!match) return 0
  let column = 0
  for (const ch of match[1]) column += ch === '\t' ? tabSize - column % tabSize : 1
  return column
}

/**
 * Vim's external registers require synchronous text access. Keep line/block
 * metadata only while the clipboard still contains the last text we wrote.
 * @param {{readText: () => string, writeText: (value: string) => boolean}} clipboard
 */
export function createClipboardRegister(clipboard) {
  /** @type {string | undefined} */
  let lastText
  const normalize = (/** @type {string} */ text) => text.replace(/\r\n?/g, '\n')
  return {
    linewise: false,
    blockwise: false,
    setText(/** @type {string} */ text, linewise = false, blockwise = false) {
      const value = normalize(text)
      if (clipboard.writeText(value)) {
        lastText = value
        this.linewise = linewise
        this.blockwise = blockwise
      }
    },
    pushText(/** @type {string} */ text, linewise = false) {
      const current = this.toString()
      this.setText(current + (linewise && current && !current.endsWith('\n') ? '\n' : '') + text,
        this.linewise || linewise, false)
    },
    clear() { this.setText('') },
    toString() {
      const value = normalize(clipboard.readText() || '')
      if (value !== lastText) {
        this.linewise = value.endsWith('\n')
        this.blockwise = false
        lastText = value
      }
      return value
    }
  }
}

/** @param {{mode: string, subMode?: string}} event */
export function vimModeLabel(event) {
  if (event.mode === 'visual') {
    if (event.subMode === 'linewise') return 'VISUAL LINE'
    if (event.subMode === 'blockwise') return 'VISUAL BLOCK'
  }
  return event.mode.toUpperCase()
}
