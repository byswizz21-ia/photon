// Zone occupée par la barre de Photon sur chaque écran (pixels logiques d'Electron), vide sans barre.
// Version minimale posée par la branche island-taskbar : la branche island-bar (bord haut ou bas,
// hauteur réglable) fournit la vraie et remplace ce fichier à la fusion.
import { screen, type Rectangle } from 'electron'
import { data } from './data'

const HEIGHT = 56

export function barRects(): { displayId: number; rect: Rectangle }[] {
  const island = data.settings.island
  if (!island.enabled) return []
  const displays = island.screen === 'all' ? screen.getAllDisplays() : [screen.getPrimaryDisplay()]
  return displays.map((d) => ({ displayId: d.id, rect: { ...d.bounds, height: HEIGHT } }))
}
