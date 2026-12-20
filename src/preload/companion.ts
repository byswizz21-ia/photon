// Pont du calque du compagnon (src/main/companion.ts) : window.companion, rien d'autre.
import { contextBridge, ipcRenderer } from 'electron'
import type { CompanionApi } from '../shared/companion'

const listen =
  <T>(channel: string) =>
  (callback: (value: T) => void): (() => void) => {
    const listener = (_event: unknown, value: T): void => callback(value)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }

const companion: CompanionApi = {
  onWorld: listen('companion:world'),
  onLook: listen('companion:look'),
  onCommand: listen('companion:command'),
  hover: (inside) => ipcRenderer.send('companion:hover', inside === true),
  menu: () => ipcRenderer.send('companion:menu'),
  active: (on) => ipcRenderer.send('companion:active', on === true)
}

contextBridge.exposeInMainWorld('companion', companion)
