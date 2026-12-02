import { createClipboardRegister, hangingIndent, vimModeLabel } from './editorHelpers'

test('Markdown marker indentation counts logical columns and tabs', () => {
  expect(hangingIndent('- item')).toBe(2)
  expect(hangingIndent('  12. item')).toBe(6)
  expect(hangingIndent('\t> quote')).toBe(6)
  expect(hangingIndent('ordinary text')).toBe(0)
  expect(hangingIndent('| table')).toBe(0)
})

test('clipboard register preserves linewise/blockwise metadata and normalizes CRLF', () => {
  let value = ''
  const reg = createClipboardRegister({ readText: () => value, writeText: text => { value = text; return true } })
  reg.setText('one\r\ntwo\r\n', true, true)
  expect(reg.toString()).toBe('one\ntwo\n')
  expect(reg.linewise).toBe(true)
  expect(reg.blockwise).toBe(true)
  value = 'external\r\n'
  expect(reg.toString()).toBe('external\n')
  expect(reg.linewise).toBe(true)
  expect(reg.blockwise).toBe(false)
  value = 'plain'
  expect(reg.toString()).toBe('plain')
  expect(reg.linewise).toBe(false)
})

test('clipboard append and clear are explicit', () => {
  let value = ''
  const reg = createClipboardRegister({ readText: () => value, writeText: text => { value = text; return true } })
  reg.setText('a')
  reg.pushText('b', true)
  expect(value).toBe('a\nb')
  reg.clear()
  expect(value).toBe('')
})

test('status distinguishes visual character, line, block and replace modes', () => {
  expect(vimModeLabel({ mode: 'normal' })).toBe('NORMAL')
  expect(vimModeLabel({ mode: 'insert' })).toBe('INSERT')
  expect(vimModeLabel({ mode: 'visual', subMode: '' })).toBe('VISUAL')
  expect(vimModeLabel({ mode: 'visual', subMode: 'linewise' })).toBe('VISUAL LINE')
  expect(vimModeLabel({ mode: 'visual', subMode: 'blockwise' })).toBe('VISUAL BLOCK')
  expect(vimModeLabel({ mode: 'replace' })).toBe('REPLACE')
})
