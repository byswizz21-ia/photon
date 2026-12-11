// Barre de Photon (îlot en mode « barre ») : écrans visés et place occupée sur chacun. Sert aux
// fenêtres de l'îlot (src/main/island.ts) et à la barre des tâches de Photon (place réservée
// aux fenêtres agrandies). Géométrie pure : src/shared/bar.ts.
import { screen, type Display, type Rectangle } from 'electron'
import { barRect, barWindow } from '../shared/bar'
import { data } from './data'

const settings = () => data.settings.island

// Écrans visés par le réglage de l'îlot (îlot seul ou barre).
export function islandDisplays(): Display[] {
  const choice = settings().screen
  if (choice === 'all') return screen.getAllDisplays()
  if (choice === 'mouse') return [screen.getDisplayNearestPoint(screen.getCursorScreenPoint())]
  return [screen.getPrimaryDisplay()]
}

// Remplacer la barre des tâches de Windows impose la barre (Démarrer et apps vivent dedans).
export const barMode = (): boolean =>
  settings().enabled && (settings().layout === 'bar' || settings().taskbar.replace)

// Photon remplace la barre des tâches de Windows : la barre prend le bord de l'écran entier
// (jamais workArea, qui exclut la place réservée à la barre elle-même) ; sinon celui de la zone
// utile, à côté de la barre de Windows.
const edgeArea = (display: Display): Rectangle =>
  settings().taskbar.replace ? display.bounds : display.workArea

// Fenêtre de la barre sur cet écran : la bande, plus la place de la carte du survol.
export const barWindowOn = (display: Display): Rectangle =>
  barWindow(edgeArea(display), settings().edge, settings().height)

// Zone occupée par la barre sur chaque écran (px, écran virtuel) ; vide sans barre.
export function barRects(): { displayId: number; rect: Rectangle }[] {
  if (!barMode()) return []
  const { edge, height } = settings()
  return islandDisplays().map((d) => ({
    displayId: d.id,
    rect: barRect(edgeArea(d), edge, height)
  }))
}
