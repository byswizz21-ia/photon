// Pont de la fenêtre de la barre de jeu (src/main/gamebar.ts) : window.gamebar, rien d'autre.
import { contextBridge, ipcRenderer } from 'electron'
import type { GameBarApi, GameBarView } from '../shared/gamebar'

const gamebar: GameBarApi = {
  onView: (callback) => {
    const listener = (_event: unknown, view: GameBarView): void => callback(view)
    ipcRenderer.on('gamebar:view', listener)
    return () => ipcRenderer.removeListener('gamebar:view', listener)
  }
}

contextBridge.exposeInMainWorld('gamebar', gamebar)
