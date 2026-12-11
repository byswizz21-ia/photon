// Barre de jeu : petite fenêtre transparente par-dessus les jeux en plein écran fenêtré ou sans
// bordure (FPS, CPU, GPU, RAM, températures, réseau). Désactivée par défaut ; créée seulement si
// la fonction est activée. Elle laisse passer tous les clics et ne prend jamais le clavier.
// Limite de Windows : rien ne se dessine par-dessus un jeu en plein écran EXCLUSIF (le jeu
// possède alors l'écran) ; la barre apparaît dès que le jeu passe en « plein écran fenêtré ».
import { app, BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import {
  GAMEBAR_SHORTCUTS,
  fpsFromAges,
  parseAges,
  shouldShow,
  type FpsState,
  type Foreground,
  type GameBarStats,
  type GameBarView
} from '../shared/gamebar'
import { data } from './data'
import source from './gamebar.cs?raw'
import { nativeTool } from './native'
import { registerShortcut, unregisterShortcut } from './shortcut'
import { cpuRam, network } from './system'
import { temperatures } from './temperatures'

const tool = nativeTool(source, 'Photon.GameBar')
const TICK_MS = 1000 // une mesure par seconde, comme le widget Système
const SIZE = { width: 760, height: 60 } // à l'échelle 1 ; la barre se cale dans le coin choisi
const MARGIN = 12

let win: BrowserWindow | undefined
let timer: ReturnType<typeof setInterval> | undefined
let busy = false // un tour à la fois (l'outil natif répond dans l'ordre)
let manual: boolean | null = null // raccourci : afficher / cacher jusqu'au changement d'app
let lastPid = -1
let visible = false
let fpsOn = false // session ETW ouverte
let fpsState: FpsState = 'ok'

type Located = Foreground & { x: number; y: number } // centre de l'écran du jeu (pixels physiques)

function parseForeground(reply: string | null): Located | null {
  try {
    const v: unknown = JSON.parse(reply ?? 'null')
    if (typeof v !== 'object' || v === null) return null
    const { pid, exe, fullscreen, x, y } = v as Record<string, unknown>
    if (typeof pid !== 'number' || typeof exe !== 'string' || typeof fullscreen !== 'boolean')
      return null
    return { pid, exe, fullscreen, x: Number(x) || 0, y: Number(y) || 0 }
  } catch {
    return null // outil indisponible : comme si rien n'était au premier plan
  }
}

function createBar(): BrowserWindow {
  const bar = new BrowserWindow({
    show: false,
    ...SIZE,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/gamebar.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })
  bar.setAlwaysOnTop(true, 'screen-saver') // au-dessus des jeux sans bordure
  bar.setIgnoreMouseEvents(true) // aucun clic capté, même sur les chiffres
  bar.webContents.on('will-navigate', (event) => event.preventDefault())
  bar.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  bar.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason !== 'clean-exit' && !bar.isDestroyed()) bar.webContents.reload()
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void bar.loadURL(`${devUrl}/gamebar.html`)
  else void bar.loadFile(join(__dirname, '../renderer/gamebar.html'))
  return bar
}

async function startFps(): Promise<void> {
  if (fpsOn || fpsState !== 'ok') return // droits refusés : pas de nouvel essai à chaque tour
  const reply = await tool.send('fps start', 3000)
  fpsOn = reply === 'ok'
  fpsState = fpsOn ? 'ok' : reply === 'denied' ? 'denied' : 'error'
  if (!fpsOn) console.warn(`[photon] barre de jeu, FPS : ${reply ?? 'outil indisponible'}`)
}

function stopFps(): void {
  if (!fpsOn) return
  fpsOn = false
  void tool.send('fps stop')
}

const number = (reply: string | null): number | null => {
  const value = reply === null ? NaN : Number.parseFloat(reply)
  return Number.isFinite(value) ? value : null
}

async function measure(fg: Located | null): Promise<GameBarStats> {
  const want = new Set(data.settings.gameBar.items)
  if (want.has('fps')) await startFps()
  else stopFps()
  const [load, temps, gpu, net, frames] = await Promise.all([
    want.has('cpu') || want.has('ram') ? cpuRam() : null,
    want.has('cpuTemp') || want.has('gpuTemp') ? temperatures() : null,
    want.has('gpu') ? tool.send('gpu', 2000) : null,
    want.has('net') ? network() : null,
    fpsOn && fg ? tool.send(`frames ${fg.pid}`, 2000) : null
  ])
  if (frames === 'off') fpsOn = false // session arrêtée ailleurs (essai des réglages) : relancée au tour suivant
  const ages = parseAges(frames)
  return {
    fps: ages ? fpsFromAges(ages) : null,
    fpsState,
    cpu: load?.cpu ?? null,
    gpu: number(gpu) ?? temps?.gpuLoad ?? null,
    ramUsed: load?.ramUsed ?? null,
    ramTotal: load?.ramTotal ?? null,
    cpuTemp: temps?.cpu ?? null,
    gpuTemp: temps?.gpu ?? null,
    down: net?.down ?? null,
    up: net?.up ?? null
  }
}

// Coin de l'écran du jeu (sinon de la souris), en pixels logiques d'Electron.
function place(bar: BrowserWindow, fg: Located | null): void {
  const { corner, scale } = data.settings.gameBar
  const display = fg
    ? screen.getDisplayNearestPoint(screen.screenToDipPoint({ x: fg.x, y: fg.y }))
    : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const width = Math.round(SIZE.width * scale)
  const height = Math.round(SIZE.height * scale)
  const b = display.bounds
  const x = corner.endsWith('left') ? b.x + MARGIN : b.x + b.width - width - MARGIN
  const y = corner.startsWith('top') ? b.y + MARGIN : b.y + b.height - height - MARGIN
  const now = bar.getBounds()
  if (now.x !== x || now.y !== y || now.width !== width || now.height !== height) {
    bar.setBounds({ x, y, width, height })
  }
}

function hideBar(): void {
  visible = false
  stopFps()
  if (win && !win.isDestroyed() && win.isVisible()) win.hide()
}

async function tick(): Promise<void> {
  const bar = win
  if (busy || !bar || bar.isDestroyed()) return
  busy = true
  try {
    const fg = parseForeground(await tool.send(`fg ${process.pid}`, 2000))
    const pid = fg?.pid ?? -1
    if (pid !== lastPid) manual = null // autre app au premier plan : la règle reprend la main
    lastPid = pid
    if (!shouldShow(data.settings.gameBar, fg, manual)) return hideBar()
    const stats = await measure(fg)
    if (win !== bar || bar.isDestroyed()) return // désactivée pendant la mesure
    const { items, corner, opacity, scale, background } = data.settings.gameBar
    const view: GameBarView = { stats, items, corner, opacity, scale, background }
    place(bar, fg)
    bar.webContents.send('gamebar:view', view)
    if (!bar.isVisible()) bar.showInactive() // jamais de vol du focus au jeu
    visible = true
  } finally {
    busy = false
  }
}

// Raccourci (et menu Debug) : montre ou cache la barre, jusqu'à ce qu'une autre app passe au
// premier plan.
export function toggleGameBar(): void {
  manual = !visible
  void tick()
}

function stopBar(): void {
  clearInterval(timer)
  timer = undefined
  hideBar()
  win?.destroy()
  win = undefined
  manual = null
}

// Démarrage et chaque changement de réglage de la barre.
export function applyGameBar(): void {
  const settings = data.settings.gameBar
  if (!settings.enabled) {
    stopBar()
    unregisterShortcut('gamebar')
    return
  }
  registerShortcut('gamebar', settings.shortcut, GAMEBAR_SHORTCUTS, toggleGameBar)
  fpsState = 'ok' // réglage touché : on retente la session FPS (droits accordés entre-temps)
  if (!win || win.isDestroyed()) win = createBar()
  timer ??= setInterval(() => void tick(), TICK_MS)
  void tick()
}

// Réglages : le compteur FPS peut-il marcher ici ? Ouvre puis ferme une session si besoin.
export async function checkFps(): Promise<FpsState> {
  if (fpsOn) return 'ok'
  const reply = await tool.send('fps start', 3000)
  if (reply === 'ok' && !visible) void tool.send('fps stop')
  else if (reply === 'ok') fpsOn = true
  return reply === 'ok' ? 'ok' : reply === 'denied' ? 'denied' : 'error'
}
