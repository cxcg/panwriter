import { defaultSettings } from './AppState'
import { parseSettings, shouldIgnoreMenuShortcut } from './editorPreferences'

test('legacy, empty and invalid settings keep the new features off', () => {
  expect(parseSettings(undefined)).toEqual(defaultSettings)
  expect(parseSettings(null)).toEqual(defaultSettings)
  expect(parseSettings({ autoUpdateApp: false })).toEqual({ ...defaultSettings, autoUpdateApp: false })
  expect(parseSettings({ vimMode: 'false', showLineNumbers: 1 })).toEqual(defaultSettings)
})

test('Vim and line numbers are independent preferences', () => {
  expect(parseSettings({ vimMode: true })).toEqual({ ...defaultSettings, vimMode: true })
  expect(parseSettings({ showLineNumbers: true })).toEqual({ ...defaultSettings, showLineNumbers: true })
  expect(parseSettings({ vimMode: true, showLineNumbers: true })).toEqual({
    ...defaultSettings, vimMode: true, showLineNumbers: true
  })
})

const ctrl = key => ({ key, control: true, meta: false, alt: false, shift: false })
const normal = { active: true, insertMode: false }
const insert = { active: true, insertMode: true }

test('Vim gets conflicting normal-mode shortcuts but the app keeps Save', () => {
  for (const key of ['v', 'f', 'b', 'i', 'o', 'n', 'p', 'c', 'a', 'x', 'r']) {
    expect(shouldIgnoreMenuShortcut(normal, ctrl(key))).toBe(true)
  }
  expect(shouldIgnoreMenuShortcut(normal, ctrl('s'))).toBe(false)
  expect(shouldIgnoreMenuShortcut(normal, { ...ctrl('s'), shift: true })).toBe(false)
  expect(shouldIgnoreMenuShortcut(normal, { ...ctrl('v'), control: false, meta: true })).toBe(false)
})

test('insert-mode paste and shortcuts outside the source editor remain native', () => {
  expect(shouldIgnoreMenuShortcut(insert, ctrl('v'))).toBe(false)
  expect(shouldIgnoreMenuShortcut(insert, ctrl('c'))).toBe(true)
  expect(shouldIgnoreMenuShortcut({ ...normal, active: false }, ctrl('v'))).toBe(false)
  expect(shouldIgnoreMenuShortcut(undefined, ctrl('f'))).toBe(false)
})
