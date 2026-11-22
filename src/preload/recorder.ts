// Pont de la fenêtre cachée qui filme (src/main/recorder.ts) : window.recorder, rien d'autre.
import { contextBridge, ipcRenderer } from 'electron'
import type { RecorderApi } from '../shared/api'

function listen<T>(channel: string) {
  return (callback: (payload: T) => void): (() => void) => {
    const listener = (_event: unknown, payload: T): void => callback(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const recorder: RecorderApi = {
  onStart: listen('rec:start'),
  onStop: listen('rec:stop'),
  started: () => ipcRenderer.send('rec:started'),
  chunk: (data) => ipcRenderer.send('rec:chunk', data),
  done: () => ipcRenderer.send('rec:done'),
  fail: (message) => ipcRenderer.send('rec:fail', message)
}

contextBridge.exposeInMainWorld('recorder', recorder)
