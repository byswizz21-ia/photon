// Pont d'un calque du compagnon (src/main/companion/window.ts) : window.companion, rien d'autre.
import { contextBridge, ipcRenderer } from 'electron'
import type { CompanionApi } from '../shared/api'

function listen<T>(channel: string) {
  return (callback: (payload: T) => void): (() => void) => {
    const listener = (_event: unknown, payload: T): void => callback(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const companion: CompanionApi = {
  onLayer: listen('companion:layer'),
  onWorld: listen('companion:world'),
  onLook: listen('companion:look'),
  onHandoff: listen('companion:handoff'),
  onLeave: listen('companion:leave'),
  hover: (inside) => ipcRenderer.send('companion:hover', inside),
  body: (body) => ipcRenderer.send('companion:body', body),
  handoff: (body) => ipcRenderer.send('companion:handoff', body),
  menu: (action) => ipcRenderer.send('companion:menu', action)
}

contextBridge.exposeInMainWorld('companion', companion)
