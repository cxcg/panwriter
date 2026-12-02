import { contextBridge, ipcRenderer } from 'electron'
import { AppState, Doc, Meta, Settings, ViewSplit } from '../src/appState/AppState'
import { Action } from '../src/appState/Action'

export type IpcApi = typeof ipcApi
type Disp = (a: Action) => void

let state: AppState | undefined = undefined
let dispatch: Disp | undefined = undefined

ipcRenderer.on('getDoc', (_e, replyChannel: string) => {
  if (state) {
    ipcRenderer.send(replyChannel, state.doc)
  }
})

export type Message = {
  type: 'initDoc';
  doc: Pick<Doc, 'md' | 'fileName' | 'filePath' | 'fileDirty'>;
  settings: Settings;
}
| {
  type: 'loadSettings';
  settings: Settings;
}
| {
  type: 'split';
  split: ViewSplit;
}
| {
  type: 'updateDoc';
  doc: Partial<Doc>;
}

ipcRenderer.on('dispatch', (_e, action: Message) => {
  if (dispatch) {
    if (action.type === 'split') {
      dispatch({ type: 'setSplitAndRender', split: action.split })
    } else {
      dispatch(action)
    }
  }
})
const chooseFormat = async (fmt: string): Promise<boolean> =>
  ipcRenderer.invoke('chooseFormat', fmt)

const readDataDirFile = async (fileName: string): Promise<Meta | undefined> =>
  ipcRenderer.invoke('readDataDirFile', fileName)

// Return an unsubscribe callback and never expose the raw IPC event.
const listen = (channel: string, cb: () => void): (() => void) => {
  const listener = () => cb()
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.removeListener(channel, listener) }
}

const ipcApi = {
  setStateAndDispatch: (s: AppState, d: Disp) => {
    state = s
    dispatch = d
  }
, send: {
    close:            () => ipcRenderer.send('close')
  , minimize:         () => ipcRenderer.send('minimize')
  , maximize:         () => ipcRenderer.send('maximize')
  , openLink:         (lnk: string) => { if (typeof lnk === 'string') ipcRenderer.send('openLink', lnk) }
  , saveDocument:     () => ipcRenderer.send('saveDocument')
  , editorShortcutContext: (active: boolean, insertMode: boolean) => ipcRenderer.send('editorShortcutContext', active, insertMode)
  }
, on: {
    addBold:          (cb: () => void)          => listen('addBold', cb)
  , addItalic:        (cb: () => void)          => listen('addItalic', cb)
  , addStrikethrough: (cb: () => void)          => listen('addStrikethrough', cb)
  , find:             (cb: () => void)          => listen('find', cb)
  , findNext:         (cb: () => void)          => listen('findNext', cb)
  , findPrevious:     (cb: () => void)          => listen('findPrevious', cb)
  , printFile:        (cb: () => void)          => ipcRenderer.on('printFile',        cb)
  , sendPlatform:     (cb: (p: string) => void) => ipcRenderer.once('sendPlatform',   (_e, p) => cb(p))
  }
, clipboard: {
    readText: (): string => ipcRenderer.sendSync('vimClipboardRead')
  , writeText: (value: string): boolean => ipcRenderer.sendSync('vimClipboardWrite', value)
  }
, chooseFormat
, readDataDirFile
}

contextBridge.exposeInMainWorld('ipcApi', ipcApi)
