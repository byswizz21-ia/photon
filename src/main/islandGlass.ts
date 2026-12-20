// Verre de l'îlot : dit à chaque fenêtre de l'îlot où elle est sur son écran, pour qu'elle
// dessine ce qu'il y a derrière elle, flouté (src/renderer/island/glass.ts). Mode « live » :
// la fenêtre filme son écran (autorisé par src/main/backdrop.ts) et s'exclut des captures pour
// ne pas se filmer elle-même, donc elle n'apparaît pas non plus dans OBS, Discord ou l'outil
// Capture. Mode « wallpaper » : fond d'écran de Windows, rien de filmé, visible partout.
import { app, type BrowserWindow, type Display, type WebContents } from 'electron'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import type { GlassPlace } from '../shared/glass'
import { data } from './data'

const sent = new WeakMap<WebContents, string>() // dernière place envoyée (JSON)
const displays = new WeakMap<WebContents, number>() // écran de chaque fenêtre de l'îlot
const hooked = new WeakSet<WebContents>()

// Même fichier que photon://wallpaper (src/main/background.ts) ; 0 : fond uni, pas d'image.
function wallpaperDate(): number {
  const path = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

// Appelé à chaque placement (tour de 2 s) : n'envoie que ce qui a changé.
export function syncGlass(win: BrowserWindow, display: Display): void {
  const page = win.webContents
  const mode = data.settings.island.glass
  if (!hooked.has(page)) {
    hooked.add(page)
    page.on('did-finish-load', () => sent.delete(page)) // rechargée : renvoyer au prochain tour
  }
  displays.set(page, display.id)
  const bounds = win.getBounds()
  const place: GlassPlace = {
    mode,
    display: { id: display.id, width: display.bounds.width, height: display.bounds.height },
    window: {
      x: bounds.x - display.bounds.x,
      y: bounds.y - display.bounds.y,
      width: bounds.width,
      height: bounds.height
    },
    wallpaper: mode === 'wallpaper' ? wallpaperDate() : 0
  }
  const json = JSON.stringify(place)
  if (sent.get(page) === json || page.isLoading()) return
  sent.set(page, json)
  win.setContentProtection(mode === 'live')
  page.send('island:glass', place)
}

// Pour src/main/backdrop.ts : écran que cette page a le droit de filmer (îlot en mode live).
export function glassCaptureDisplay(page: WebContents): number | null {
  if (data.settings.island.glass !== 'live') return null
  return displays.get(page) ?? null
}
