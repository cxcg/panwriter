import { defaultSettings, Settings } from './AppState'

export const parseSettings = (data: unknown): Settings => {
  const values = data && typeof data === 'object' && !Array.isArray(data)
    ? data as Record<string, unknown>
    : {}
  const getBoolean = (key: keyof Settings): boolean =>
    typeof values[key] === 'boolean' ? values[key] as boolean : defaultSettings[key]
  return {
    autoUpdateApp: getBoolean('autoUpdateApp'),
    vimMode: getBoolean('vimMode'),
    showLineNumbers: getBoolean('showLineNumbers')
  }
}

export interface EditorShortcutContext {
  active: boolean
  insertMode: boolean
}

interface ShortcutInput {
  key: string
  control: boolean
  meta: boolean
  alt: boolean
  shift: boolean
}

// The application still owns Save, shifted shortcuts and Cmd shortcuts on macOS.
// Only unmodified Ctrl combinations used by Vim are taken from the native menu,
// and only while the source editor is focused.
const normalKeys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'i', 'n', 'o', 'p', 'q', 'r', 'u', 'v', 'x', 'y']
const insertKeys = ['c', 'i']

export const shouldIgnoreMenuShortcut = (context: EditorShortcutContext | undefined, input: ShortcutInput): boolean =>
  !!context && context.active && input.control && !input.meta && !input.alt && !input.shift &&
  (context.insertMode ? insertKeys : normalKeys).indexOf(input.key.toLowerCase()) !== -1
