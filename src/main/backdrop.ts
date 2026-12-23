// Flou réglable en mode fenêtre (réglage liveBlur) : Windows ne laisse pas régler son flou
// acrylic, alors Photon filme l'écran derrière lui et le floute lui-même (theme/LiveBackdrop.svelte).
// La fenêtre est exclue de la capture (WDA_EXCLUDEFROMCAPTURE) : on ne filme que ce qu'il y a
// derrière. L'interface ne filme que fenêtre visible : ≈ 2 % de CPU ouvert, rien caché.
// V5 : le même gestionnaire accorde au calque du corps du compagnon le son du PC (groove.ts).
import {
  BrowserWindow,
  desktopCapturer,
  screen,
  session,
  webContents,
  type DesktopCapturerSource
} from 'electron'
import { captureFor } from './companion/groove'
import { data } from './data'
import { glassCaptureDisplay } from './islandGlass'

const WARM_UP_MS = 5000 // liste des écrans lue après le démarrage, pas pendant

// Liste lue à l'avance (≈ 400 ms) : la capture démarre alors en ≈ 250 ms à l'ouverture.
let sources: DesktopCapturerSource[] = []

async function refresh(): Promise<void> {
  sources = await desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .catch(() => sources)
}

export const liveBlurOn = (): boolean => data.settings.liveBlur && data.settings.mode === 'window'

// Source de l'écran où se trouve la fenêtre.
async function screenOf(win: BrowserWindow | null): Promise<DesktopCapturerSource | undefined> {
  if (!win || win.isDestroyed()) return undefined
  const id = String(screen.getDisplayMatching(win.getBounds()).id)
  if (!sources.some((s) => s.display_id === id)) await refresh()
  return sources.find((s) => s.display_id === id)
}

export function startBackdrop(win: BrowserWindow): void {
  setTimeout(() => void refresh(), WARM_UP_MS)
  screen.on('display-added', () => void refresh())
  screen.on('display-removed', () => void refresh())
  screen.on('display-metrics-changed', () => void refresh())
  // Seules la page de Photon (flou réglable) et celles de l'îlot (verre filmé,
  // src/main/islandGlass.ts) peuvent filmer, et seulement l'écran sous leur fenêtre ; le calque du
  // corps du compagnon peut écouter la musique (groove.ts). Sinon : refus.
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const page = request.frame && webContents.fromFrame(request.frame)
    if (!page) return callback({})
    const music = await captureFor(page, (p) => screenOf(BrowserWindow.fromWebContents(p)))
    if (music) return callback(music)
    const display =
      page === win.webContents
        ? liveBlurOn() && screen.getDisplayMatching(win.getBounds()).id
        : glassCaptureDisplay(page)
    if (!display) return callback({})
    const id = String(display)
    if (!sources.some((s) => s.display_id === id)) await refresh()
    const source = sources.find((s) => s.display_id === id)
    callback(source ? { video: source } : {})
  })
}
