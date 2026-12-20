// Pont de la fenêtre de l'îlot (src/main/island.ts) : window.island, et window.photon pour les
// widgets de la barre (mêmes droits qu'un widget épinglé sur le bureau, src/main/ipc.ts).
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { IslandApi } from '../shared/island'
import './index' // --- bar --- window.photon aussi : les widgets de la barre en ont besoin

function listen<T>(channel: string) {
  return (callback: (payload: T) => void): (() => void) => {
    const listener = (_event: unknown, payload: T): void => callback(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const island: IslandApi = {
  onView: listen('island:view'),
  onLook: listen('island:look'),
  hover: (inside) => ipcRenderer.send('island:hover', inside),
  open: () => ipcRenderer.send('island:open'),
  music: (command) => ipcRenderer.send('island:music', command),
  // --- wave ---
  onWave: listen('island:wave'),
  // --- actions ---
  wheel: (steps) => ipcRenderer.send('island:wheel', steps),
  pathForFile: (file) => webUtils.getPathForFile(file),
  drop: (paths) => ipcRenderer.send('island:drop', paths),
  detach: () => ipcRenderer.send('island:detach'),
  // --- bar ---
  onState: listen('island:state'),
  barPatch: (patch) => ipcRenderer.send('island:barPatch', patch),
  // --- glass ---
  onGlass: listen('island:glass'),
  // --- taskbar ---
  taskbar: () => ipcRenderer.invoke('island:taskbar'),
  onTaskbar: listen('island:taskbar'),
  taskbarClick: (id, middle) => ipcRenderer.send('island:tb-click', id, middle),
  taskbarWindow: (hwnd) => ipcRenderer.send('island:tb-window', hwnd),
  taskbarStart: () => ipcRenderer.send('island:tb-start'),
  taskbarMenu: () => ipcRenderer.send('island:tb-menu'),
  taskbarAppMenu: (id) => ipcRenderer.send('island:tb-app-menu', id),
  tray: () => ipcRenderer.invoke('island:tray'),
  onTray: listen('island:tray'),
  trayClick: (id, button) => ipcRenderer.send('island:tray-click', id, button)
}

contextBridge.exposeInMainWorld('island', island)
