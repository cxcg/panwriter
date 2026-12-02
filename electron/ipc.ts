import { BrowserWindow, clipboard, ipcMain, shell, WebContents } from 'electron'
import { Doc } from '../src/appState/AppState'
import { readDataDirFile } from './dataDir'
import { Message } from './preload'
import { EditorShortcutContext, shouldIgnoreMenuShortcut } from '../src/appState/editorPreferences'

const shortcutContexts = new WeakMap<WebContents, EditorShortcutContext>()

export const installEditorShortcutHandling = (win: BrowserWindow) => {
  win.webContents.on('before-input-event', (_event, input) => {
    win.webContents.setIgnoreMenuShortcuts(shouldIgnoreMenuShortcut(shortcutContexts.get(win.webContents), input))
  })
  win.on('blur', () => {
    if (!win.isDestroyed()) win.webContents.setIgnoreMenuShortcuts(false)
  })
  win.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) shortcutContexts.delete(win.webContents)
  })
}

// this file contains the IPC functionality of the main process.
// for the renderer process's part see electron/preload.ts

export const init = () => {
  ipcMain.on('editorShortcutContext', (event, active: unknown, insertMode: unknown) => {
    if (typeof active === 'boolean' && typeof insertMode === 'boolean') {
      shortcutContexts.set(event.sender, { active, insertMode })
      if (!active) event.sender.setIgnoreMenuShortcuts(false)
    }
  })

  // Vim's external registers have a synchronous interface. Expose only
  // plain-text clipboard reads/writes, not the Electron clipboard object.
  ipcMain.on('vimClipboardRead', event => {
    try {
      event.returnValue = clipboard.readText()
    } catch (error) {
      console.warn('Could not read clipboard', error)
      event.returnValue = ''
    }
  })
  ipcMain.on('vimClipboardWrite', (event, value: unknown) => {
    try {
      if (typeof value !== 'string') {
        event.returnValue = false
        return
      }
      clipboard.writeText(value)
      event.returnValue = true
    } catch (error) {
      console.warn('Could not write clipboard', error)
      event.returnValue = false
    }
  })

  ipcMain.on('close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    win?.close()
  })

  ipcMain.on('minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    win?.minimize()
  })

  ipcMain.on('maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    // win.isMaximized() ? win.unmaximize() : win.maximize()
    win?.setFullScreen( !win.isFullScreen() )
  })

  ipcMain.on('openLink', (_event, link: string) => {
    shell.openExternal(link)
  })

  ipcMain.handle('readDataDirFile', async (_event, fileName: string) => {
    const [ meta ] = await readDataDirFile(fileName)
    return meta
  })
}

export const getDoc = async (win: BrowserWindow): Promise<Doc> => {
  const replyChannel = 'getDoc' + Math.random().toString()
  win.webContents.send('getDoc', replyChannel)
  return new Promise(resolve => {
    ipcMain.once(replyChannel, (_event, doc) => {
      resolve(doc)
    })
  })
}

export const sendMessage = (win: BrowserWindow, msg: Message) => {
  win.webContents.send('dispatch', msg)
}

export const sendPlatform = (win: BrowserWindow) => {
  win.webContents.send('sendPlatform', process.platform)
}

export type Command = 'printFile'
  | 'find' | 'findNext' | 'findPrevious'
  | 'addBold' | 'addItalic' | 'addStrikethrough'

export const sendCommand = (win: BrowserWindow, cmd: Command) => {
  win.webContents.send(cmd)
}
