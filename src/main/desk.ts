// Widgets épinglés sur le bureau : une fenêtre transparente, sans cadre, par widget épinglé du
// profil actif (8 au plus), confiée à la fenêtre du bureau (desk.cs) pour rester derrière les
// autres fenêtres et visible avec « Afficher le bureau ». Fenêtres créées au démarrage puis
// seulement montrées, cachées ou réutilisées (règle « instantané »).
// La fenêtre de Photon reste la seule à écrire le profil : position, taille, réglages et
// désépinglage lui sont envoyés (photon:deskPatch), elle les enregistre comme un geste à elle,
// puis chaque enregistrement redescend ici (refreshDesks).
import { app, BrowserWindow, screen, type Rectangle, type WebContents } from 'electron'
import { join } from 'node:path'
import type { DeskPatch } from '../shared/api'
import { DESK_SIZE, MAX_DESK, parseDesk, type Bounds } from '../shared/model'
import { data } from './data'
import source from './desk.cs?raw'
import { nativeTool } from './native'
import { addMirror, send } from './window'

const MAX_SETTINGS = 200_000 // caractères JSON des réglages d'un widget
const MARGIN = 24 // px entre un widget posé d'office et le bord de l'écran
const MIN_VISIBLE = 48 // px d'un widget qui doivent rester sur un écran

const tool = nativeTool(source, 'Photon.Desk')

interface Slot {
  win: BrowserWindow
  id: string | null // widget affiché ; null : fenêtre cachée, prête à resservir
  loaded: boolean
}

const slots: Slot[] = []
let quitting = false
let rebuild: ReturnType<typeof setTimeout> | undefined

// Rectangle des cases recouvert par au moins MIN_VISIBLE px dans chaque sens.
const overlaps = (b: Rectangle, area: Rectangle): boolean =>
  Math.min(b.x + b.width, area.x + area.width) - Math.max(b.x, area.x) >= MIN_VISIBLE &&
  Math.min(b.y + b.height, area.y + area.height) - Math.max(b.y, area.y) >= MIN_VISIBLE

// Écran débranché ou résolution changée : un widget hors de tous les écrans revient en haut à
// droite de l'écran principal, à sa taille (bornée). La position enregistrée n'est pas touchée :
// rebrancher l'écran le remet à sa place.
export function visibleBounds(saved: Bounds, areas: Rectangle[], primary: Rectangle): Bounds {
  if (areas.some((area) => overlaps(saved, area))) return saved
  const width = Math.min(saved.width, primary.width)
  const height = Math.min(saved.height, primary.height)
  return {
    x: primary.x + primary.width - width - MARGIN,
    y: primary.y + MARGIN,
    width,
    height
  }
}

// Place proposée à l'épinglage : en haut à droite de l'écran de la souris, décalée pour chaque
// widget déjà épinglé (pas d'empilement exact).
export function pinBounds(area: Rectangle, w: number, h: number, rank: number): Bounds {
  const width = Math.min(Math.max(DESK_SIZE.minWidth, Math.round(w)), area.width)
  const height = Math.min(Math.max(DESK_SIZE.minHeight, Math.round(h)), area.height)
  const shift = (rank % MAX_DESK) * MARGIN
  return {
    x: area.x + Math.max(0, area.width - width - MARGIN - shift),
    y: area.y + Math.min(MARGIN + shift, Math.max(0, area.height - height)),
    width,
    height
  }
}

const hwndOf = (win: BrowserWindow): string => {
  const handle = win.getNativeWindowHandle()
  return (
    handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0))
  ).toString()
}

async function pinToDesktop(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) return
  const reply = await tool.send(`pin ${hwndOf(win)}`)
  if (reply !== 'owner')
    console.warn(`[photon] widget sur le bureau : ${reply ?? 'outil indisponible'}`)
}

// Clic dans un widget épinglé : Windows le remonte devant tout ; on le redescend aussitôt.
const sendToBottom = (win: BrowserWindow): void => {
  if (!win.isDestroyed()) void tool.send(`bottom ${hwndOf(win)}`)
}

const slotOf = (sender: WebContents): Slot | undefined =>
  slots.find((slot) => slot.win.webContents === sender)

function patch(update: DeskPatch): void {
  send('photon:deskPatch', update)
}

function persist(slot: Slot): void {
  if (slot.id && !slot.win.isDestroyed()) patch({ id: slot.id, desk: slot.win.getBounds() })
}

function createSlot(): Slot {
  const win = new BrowserWindow({
    show: false,
    width: 300,
    height: 200,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false, // fenêtre transparente : la poignée de l'interface redimensionne (deskResize)
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    title: 'Widget Photon',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
      // backgroundThrottling laissé actif : fenêtre cachée ou couverte = minuteries ralenties.
    }
  })
  const slot: Slot = { win, id: null, loaded: false }
  slots.push(slot)
  addMirror(win.webContents)
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // Widget planté jusqu'au processus : seule sa fenêtre recharge.
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return
    console.error(`[photon] widget sur le bureau arrêté (${reason}), rechargement`)
    slot.loaded = false
    win.webContents.reload()
  })
  win.webContents.on('did-finish-load', () => {
    slot.loaded = true
    show(slot)
  })
  // Alt+F4 sur un widget épinglé : rien (on désépingle depuis son bouton ou Photon).
  win.on('close', (event) => {
    if (!quitting) event.preventDefault()
  })
  win.on('session-end', () => (quitting = true))
  win.on('focus', () => sendToBottom(win))
  win.on('moved', () => persist(slot))
  // Fenêtre détruite par Windows (explorateur relancé : la fenêtre du bureau à qui elle était
  // confiée disparaît avec elle) : on la recrée une fois le bureau revenu.
  win.on('closed', () => {
    slots.splice(slots.indexOf(slot), 1)
    if (quitting) return
    clearTimeout(rebuild)
    rebuild = setTimeout(refreshDesks, 3000)
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void win.loadURL(`${devUrl}/desk.html`)
  else void win.loadFile(join(__dirname, '../renderer/desk.html'))
  return slot
}

function show(slot: Slot): void {
  const { win, id } = slot
  if (!slot.loaded || win.isDestroyed()) return
  const widget = id ? data.profile.widgets.find((w) => w.id === id) : undefined
  win.webContents.send('photon:desk', { id: widget ? id : null, state: { ...data } })
  if (!widget?.desk) return
  const areas = screen.getAllDisplays().map((d) => d.workArea)
  const target = visibleBounds(widget.desk, areas, screen.getPrimaryDisplay().workArea)
  const now = win.getBounds()
  if (
    now.x !== target.x ||
    now.y !== target.y ||
    now.width !== target.width ||
    now.height !== target.height
  )
    win.setBounds(target)
  if (!win.isVisible()) {
    win.showInactive()
    void pinToDesktop(win)
  }
}

// Après chaque enregistrement (profil, thème, réglages, bascule) et au démarrage : une fenêtre
// par widget épinglé du profil actif, l'état à jour envoyé à chacune.
export function refreshDesks(): void {
  if (quitting) return
  const pinned = data.profile.widgets.filter((w) => w.desk).slice(0, MAX_DESK)
  const ids = new Set(pinned.map((w) => w.id))
  for (const slot of slots) {
    if (slot.id && !ids.has(slot.id)) {
      slot.id = null
      slot.win.hide()
    }
  }
  for (const widget of pinned) {
    const slot =
      slots.find((s) => s.id === widget.id) ?? slots.find((s) => s.id === null) ?? createSlot()
    slot.id = widget.id
  }
  for (const slot of slots) show(slot)
}

export function startDesks(): void {
  app.on('before-quit', () => (quitting = true))
  let timer: ReturnType<typeof setTimeout> | undefined
  const replace = (): void => {
    clearTimeout(timer)
    timer = setTimeout(refreshDesks, 500) // plusieurs événements d'écran d'affilée
  }
  screen.on('display-added', replace)
  screen.on('display-removed', replace)
  screen.on('display-metrics-changed', replace)
  refreshDesks()
}

// --- Appels de la fenêtre de Photon ---

// « Épingler au bureau » : place proposée, enregistrée par l'interface (photon:deskPatch).
// w, h : taille actuelle de la carte en px.
export function deskPin(id: unknown, w: unknown, h: unknown): void {
  if (typeof id !== 'string' || !id || id.length > 200) return
  const desk = placeFor(w, h)
  if (desk) patch({ id, desk })
}

// Îlot › lecteur détaché : widget de ce type (déjà dans le profil ou ajouté par l'interface).
export function deskAdd(type: string, w: number, h: number): void {
  const desk = placeFor(w, h)
  if (desk) patch({ id: '', add: type, desk })
}

function placeFor(w: unknown, h: unknown): Bounds | null {
  const size = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  const rank = data.profile.widgets.filter((widget) => widget.desk).length
  if (rank >= MAX_DESK) return null
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  return pinBounds(area, size(w, 300), size(h, 200), rank)
}

// --- Appels d'une fenêtre de widget épinglé (le widget est celui de l'expéditeur) ---

export const deskWidget = (sender: WebContents): string | null => slotOf(sender)?.id ?? null

export function deskSave(sender: WebContents, settings: unknown): void {
  const id = slotOf(sender)?.id
  if (!id || typeof settings !== 'object' || settings === null || Array.isArray(settings)) return
  try {
    if (JSON.stringify(settings).length > MAX_SETTINGS) return
  } catch {
    return
  }
  patch({ id, settings: settings as Record<string, unknown> })
}

export function deskUnpin(sender: WebContents): void {
  const id = slotOf(sender)?.id
  if (id) patch({ id, desk: null })
}

// Poignée de redimensionnement : taille demandée en px ; enregistrée au lâcher (done).
export function deskResize(sender: WebContents, w: unknown, h: unknown, done: unknown): void {
  const slot = slotOf(sender)
  if (!slot?.id || typeof w !== 'number' || typeof h !== 'number') return
  const bounds = parseDesk({ ...slot.win.getBounds(), width: w, height: h })
  if (!bounds) return
  slot.win.setBounds(bounds)
  if (done === true) persist(slot)
}
