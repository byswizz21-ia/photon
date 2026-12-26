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
  menu: (action) => ipcRenderer.send('companion:menu', action),
  // V1 · bulle : le processus principal valide chaque argument.
  onBubble: listen('companion:bubble'),
  onSummon: listen<void>('companion:summon'),
  open: (open) => ipcRenderer.send('companion:open', open),
  focus: (want) => ipcRenderer.send('companion:focus', want),
  ask: (text, show) => ipcRenderer.send('companion:ask', text, show),
  next: () => ipcRenderer.send('companion:next'),
  endGuide: () => ipcRenderer.send('companion:guide-end'),
  approve: (id, allow) => ipcRenderer.send('companion:approve', id, allow),
  mode: (mode) => ipcRenderer.send('companion:mode', mode),
  stop: () => ipcRenderer.send('companion:stop'),
  // V3 · notification annoncée dans la bulle
  announceClick: () => ipcRenderer.send('companion:announce-click'),
  // V2 · gestes demandés par Claude (outils aller_vers, montrer, emotion)
  onGesture: listen('companion:gesture'),
  // V5 · musique de Photon qui joue : casque et danse
  onMusic: listen('companion:music')
}

contextBridge.exposeInMainWorld('companion', companion)
