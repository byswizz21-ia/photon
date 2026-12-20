// Compagnon de bureau (V0, spec design/compagnon/SPEC.md) : une boule de lumière qui vit sur le
// haut des fenêtres. Un calque transparent couvre l'écran principal et laisse passer la souris,
// sauf sur le compagnon. Ici : création du calque 5 s après le lancement, lecture des fenêtres
// (src/main/windows.cs) pendant qu'il est éveillé, monde envoyé au calque, menu du clic droit.
// Physique et dessin : src/renderer/companion/.
import { app, BrowserWindow, ipcMain, Menu, screen, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import type { Settings } from '../shared/model'
import {
  COMPANION_RADIUS,
  buildWorld,
  parseWindowList,
  type CompanionCommand,
  type CompanionLook
} from '../shared/companion'
import { data } from './data'
import { nativeTool } from './native'
import source from './windows.cs?raw'

const tool = nativeTool(source, 'Photon.Windows')
const START_MS = 5000 // calque créé après la mise en route : l'ouverture de Photon reste instantanée
const REST_MS = 250 // lecture des fenêtres au repos
const FAST_MS = 33 // pendant qu'une fenêtre bouge
const FAST_FOR_MS = 1000
const HIDE_MS = 60 * 60_000 // menu › Se cacher 1 h

let win: BrowserWindow | undefined
let started = false
let active = false // éveillé et visible : le monde est relu
let polling = false
let fastUntil = 0
let lastRects = ''
let lastWorld = ''
let accent = ''
let hideTimer: ReturnType<typeof setTimeout> | undefined
let actions: { update(patch: Partial<Settings>): void; openSettings(): void }

const settings = (): Settings['companion'] => data.settings.companion
const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
// ponytail: écran principal seulement ; un calque par écran (spec) quand il saura changer d'écran
const display = (): Electron.Display => screen.getPrimaryDisplay()

export function startCompanion(next: typeof actions): void {
  actions = next
  const fromLayer = (channel: string, run: (...args: unknown[]) => void): void => {
    ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
      if (win && !win.isDestroyed() && event.sender === win.webContents) run(...args)
    })
  }
  fromLayer('companion:hover', (inside) =>
    win?.setIgnoreMouseEvents(inside !== true, { forward: true })
  )
  fromLayer('companion:active', (on) => {
    active = on === true
    if (active) void poll()
  })
  fromLayer('companion:menu', menu)
  const place = (): void => void (win && !win.isDestroyed() && win.setBounds(display().bounds))
  screen.on('display-added', place)
  screen.on('display-removed', place)
  screen.on('display-metrics-changed', place)
  setTimeout(() => {
    started = true
    syncCompanion()
  }, START_MS)
}

// Réglages changés (ou démarrage) : crée, met à jour ou retire le calque.
export function syncCompanion(): void {
  if (!started) return
  if (!settings().enabled) {
    win?.destroy()
    win = undefined
    active = false
    tool.stop()
    return
  }
  if (!win || win.isDestroyed()) win = create()
  sendLook()
}

// Accent du thème (src/main/toast.ts, setToastLook).
export function setCompanionAccent(next: string): void {
  accent = next
  sendLook()
}

function sendLook(): void {
  if (!win || win.isDestroyed()) return
  const look: CompanionLook = {
    accent,
    radius: COMPANION_RADIUS[settings().size],
    reduced: data.settings.reduceMotion
  }
  win.webContents.send('companion:look', look)
  lastWorld = '' // taille changée : plateformes recalculées
}

function command(name: CompanionCommand): void {
  if (win && !win.isDestroyed()) win.webContents.send('companion:command', name)
}

function create(): BrowserWindow {
  const layer = new BrowserWindow({
    show: false,
    ...display().bounds,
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
      preload: join(__dirname, '../preload/companion.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })
  layer.setIgnoreMouseEvents(true, { forward: true })
  layer.webContents.on('will-navigate', (event) => event.preventDefault())
  layer.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  layer.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason !== 'clean-exit' && !layer.isDestroyed()) layer.webContents.reload()
  })
  layer.webContents.on('did-finish-load', () => {
    lastWorld = ''
    sendLook()
    layer.showInactive()
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void layer.loadURL(`${devUrl}/companion.html`)
  else void layer.loadFile(join(__dirname, '../renderer/companion.html'))
  return layer
}

// Fenêtres relues tant qu'il est éveillé : toutes les 250 ms, toutes les 33 ms pendant qu'une
// fenêtre bouge. Monde envoyé seulement s'il a changé.
async function poll(): Promise<void> {
  if (polling) return
  polling = true
  try {
    while (active && win && !win.isDestroyed()) {
      const list = parseWindowList(await tool.send(`list ${process.pid}`, 2000))
      if (list && win && !win.isDestroyed()) {
        const { bounds, workArea } = display()
        const wins = list.wins.map((w) => {
          const r = screen.screenToDipRect(null, {
            x: w.l,
            y: w.t,
            width: w.r - w.l,
            height: w.b - w.t
          })
          const l = r.x - bounds.x
          const t = r.y - bounds.y
          return { ...w, l, t, r: l + r.width, b: t + r.height }
        })
        const rects = JSON.stringify(wins)
        if (rects !== lastRects) fastUntil = Date.now() + FAST_FOR_MS
        lastRects = rects
        const R = COMPANION_RADIUS[settings().size]
        const floor = workArea.y + workArea.height - bounds.y
        const world = buildWorld({ fg: list.fg, wins }, bounds.width, bounds.height, floor, 4 * R)
        const json = JSON.stringify(world)
        if (json !== lastWorld) win.webContents.send('companion:world', world)
        lastWorld = json
      }
      await delay(Date.now() < fastUntil ? FAST_MS : REST_MS)
    }
  } finally {
    polling = false
  }
}

function menu(): void {
  if (!win || win.isDestroyed()) return
  Menu.buildFromTemplate([
    { label: 'Dormir', click: () => command('sleep') },
    {
      label: 'Se cacher 1 h',
      click: () => {
        command('hide')
        clearTimeout(hideTimer)
        hideTimer = setTimeout(() => command('show'), HIDE_MS)
      }
    },
    { type: 'separator' },
    { label: 'Réglages…', click: () => actions.openSettings() },
    {
      label: 'Désactiver le compagnon',
      click: () => actions.update({ companion: { ...settings(), enabled: false } })
    }
  ]).popup({ window: win })
}
