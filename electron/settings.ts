import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import * as jsYaml from 'js-yaml'
import { EditorPreferenceKey, Settings } from '../src/appState/AppState'
import { parseSettings } from '../src/appState/editorPreferences'
import { dataDir } from './dataDir'

const settingsFile = join(dataDir, 'settings.yaml')
const lockFile = settingsFile + '.lock'
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code

// Do not overwrite a malformed YAML file when changing preferences.
const readSettingsDocument = async (): Promise<Record<string, unknown>> => {
  try {
    const data = jsYaml.load(await readFile(settingsFile, 'utf8'))
    if (data == null) return {}
    if (typeof data !== 'object' || Array.isArray(data) || Object.getPrototypeOf(data) !== Object.prototype) {
      throw new Error('settings.yaml must contain a YAML mapping')
    }
    return data as Record<string, unknown>
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return {}
    throw error
  }
}

export const loadSettings = async (): Promise<Settings> => {
  try {
    return parseSettings(await readSettingsDocument())
  } catch (error) {
    console.warn('Could not read settings.yaml', error)
    return parseSettings(undefined)
  }
}

// Serialize read/merge/write across processes, including Windows and Linux
// where multiple PanWriter instances can run. A stale lock after a crash is
// recoverable after 60 seconds.
const acquireSettingsLock = async () => {
  await mkdir(dataDir, { recursive: true })
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      return await open(lockFile, 'wx')
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error
      try {
        const info = await stat(lockFile)
        if (Date.now() - info.mtimeMs > 60000) await unlink(lockFile)
      } catch (lockError) {
        if (errorCode(lockError) !== 'ENOENT') throw lockError
      }
      await delay(50)
    }
  }
  throw new Error('settings.yaml is being updated by another PanWriter instance')
}

export const saveEditorSetting = async (key: EditorPreferenceKey, enabled: boolean): Promise<Settings> => {
  const lock = await acquireSettingsLock()
  const temporaryFile = settingsFile + '.' + process.pid + '.' + Date.now() + '.tmp'
  try {
    // Read the latest document under the lock and preserve unrelated settings.
    const data = { ...await readSettingsDocument(), [key]: enabled }
    await writeFile(temporaryFile, jsYaml.dump(data), { encoding: 'utf8', flag: 'wx' })
    await rename(temporaryFile, settingsFile)
    return parseSettings(data)
  } finally {
    try {
      await unlink(temporaryFile).catch(error => {
        if (errorCode(error) !== 'ENOENT') console.warn('Could not remove temporary settings file', error)
      })
    } finally {
      try {
        await lock.close()
      } finally {
        await unlink(lockFile).catch(error => console.warn('Could not remove settings lock', error))
      }
    }
  }
}
