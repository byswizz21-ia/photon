// Calques du compagnon : une fenêtre transparente par écran, sur sa zone de travail, toujours
// devant, jamais active. La souris passe au travers sauf sur le corps (companion:hover). Le corps
// vit dans un seul calque à la fois (le « propriétaire ») et passe au voisin par companion:handoff.
// Clavier : seulement bulle ouverte à la demande de l'utilisateur, le calque du corps devient
// activable le temps de la saisie, puis rend le focus à la fenêtre d'avant.
import { app, BrowserWindow, ipcMain, screen, type IpcMainEvent, type WebContents } from 'electron'
import { join } from 'node:path'
import type {
  BodyMove,
  BodySnapshot,
  BodyState,
  CompanionBody,
  CompanionBubble,
  CompanionLayer,
  CompanionWear,
  CompanionLook,
  CompanionMusic,
  CompanionWorld,
  ToastLook
} from '../../shared/api'
import { COMPANION_SIZES, type Bounds, type Settings } from '../../shared/model'
import { data } from '../data'
import { toastLook } from '../toast'
import { activate, armClick, startWindows } from '../windows'
import { startWorld, type WorldLoop } from './world'

const START_DELAY_MS = 8000 // après l'outil des écrans (5 s) : pas de pic au lancement
const DISPLAYS_DEBOUNCE_MS = 500
const METRICS_MS = 10_000
const STATES: readonly BodyState[] = ['perched', 'moving', 'falling', 'grabbed', 'asleep', 'hidden']
const MAX_ID = 200 // id de plateforme : handle ou « sol:<écran> »
const MAX_COORD = 1_000_000
const MAX_MOVE_KEYS = 16 // déplacement en cours (move) : petit objet plat
const MAX_MOVE_TEXT = 16
const CRASH_LIMIT = 3 // rechargements après plantage, au plus, par minute
const CRASH_WINDOW_MS = 60_000
const PROTECT_MS = 50 // le temps que Windows recompose l'écran sans les calques
const FOCUS_CHECK_MS = 150 // focus refusé par Windows : le calque redevient inactivable

interface Layer {
  win: BrowserWindow
  screen: number
  area: Bounds
  ready: boolean // page chargée : peut recevoir les messages
  busy: boolean // plein écran : calque caché (affichage direct d'un jeu)
  awake: boolean // a le corps, ou va peut-être le recevoir ; sinon caché, il ne coûte rien
  crashes: number[] // heures des derniers plantages
  handle: string // HWND en décimal, pour l'outil natif
}

// Calque qui porte le corps ; snapshot null : il y apparaît. sent : handoff déjà envoyé.
interface Owner {
  screen: number
  snapshot: BodySnapshot | null
  sent: boolean
}

let layers: Layer[] = []
let world: WorldLoop | null = null
let lastWorld: CompanionWorld | null = null
let owner: Owner | null = null
let spawnPending = false // choisir le calque d'apparition au prochain monde
let colors: ToastLook | null = null
let booted = false // délai de démarrage passé
let windowsStarted = false
let displaysTimer: ReturnType<typeof setTimeout> | undefined
let metricsTimer: ReturnType<typeof setInterval> | undefined
let bubble: CompanionBubble | null = null // dernier état de la bulle, pour un calque qui se charge
let music: CompanionMusic | null = null // V5 · musique de Photon, pour un calque qui se charge
let keyboard: Layer | null = null // calque activable qui a le clavier
let restoreTo: string | null = null // fenêtre active avant la prise du clavier
let bodyState: BodyState | null = null // dernier état signalé par le calque du corps

export function startCompanion(): void {
  registerChannels()
  screen.on('display-added', displaysChanged)
  screen.on('display-removed', displaysChanged)
  screen.on('display-metrics-changed', displaysChanged)
  app.on('browser-window-focus', (_event, focused) => raiseLayers(focused))
  setTimeout(() => {
    booted = true
    applyCompanion(data.settings)
  }, START_DELAY_MS)
}

// Réglages changés : Activé crée ou détruit tout ; Taille et réduction des animations → look.
export function applyCompanion(settings: Settings): void {
  if (!booted) return
  const on = settings.companion.enabled
  if (on && !world) enable()
  else if (!on && world) disable()
  else if (on) {
    broadcast('companion:look', look())
    world?.refresh() // la largeur minimale des plateformes suit le diamètre
  }
}

// Thème changé (accent déjà contrôlé par setToastLook).
export function setCompanionLook(theme: ToastLook): void {
  if (JSON.stringify(colors) === JSON.stringify(theme)) return
  colors = theme
  broadcast('companion:look', look())
}

// Accessoire selon l'app active, et calme pendant un pomodoro (life.ts).
let mood: { wear: CompanionWear | null; calm: boolean } = { wear: null, calm: false }

export function setCompanionMood(next: typeof mood): void {
  if (next.wear === mood.wear && next.calm === mood.calm) return
  mood = next
  broadcast('companion:look', look())
}

const diameter = (): number => COMPANION_SIZES[data.settings.companion.size][1]

function look(): CompanionLook {
  const theme = colors ?? toastLook()
  return {
    accent: theme?.accent ?? '', // vide : le calque garde les tokens
    onAccent: theme?.onAccent ?? '',
    reduceMotion: data.settings.reduceMotion,
    size: diameter(),
    roam: data.settings.companion.roam && !mood.calm,
    wear: mood.wear,
    material: data.settings.companion.material,
    skin: data.settings.companion.skin,
    ...(theme
      ? { radius: theme.radius, font: theme.font, weight: theme.weight, scale: theme.scale }
      : {})
  }
}

function ensureWindows(): void {
  if (windowsStarted) return
  windowsStarted = true
  startWindows()
}

// Activé seulement : désactivé, aucun outil natif ni PowerShell.
function enable(): void {
  ensureWindows()
  world?.stop()
  destroyLayers()
  clearInterval(metricsTimer)
  createLayers()
  world = startWorld(receiveWorld, diameter)
  if (!app.isPackaged) metricsTimer = setInterval(logMetrics, METRICS_MS)
}

function disable(): void {
  world?.stop()
  world = null
  destroyLayers()
  lastWorld = null
  owner = null
  spawnPending = false
  clearInterval(metricsTimer)
}

function createLayers(): void {
  layers = screen.getAllDisplays().map((display) => createLayer(display.id, display.workArea))
  owner = null
  bodyState = null
  spawnPending = true
}

function destroyLayers(): void {
  keyboard = null
  restoreTo = null
  for (const layer of layers) if (!layer.win.isDestroyed()) layer.win.destroy()
  layers = []
}

// Écrans branchés, débranchés, déplacés ou mis à l'échelle : on repart de zéro.
function displaysChanged(): void {
  clearTimeout(displaysTimer)
  displaysTimer = setTimeout(() => {
    if (!world) return
    destroyLayers()
    lastWorld = null // ancien découpage des écrans
    createLayers()
    world?.refresh()
  }, DISPLAYS_DEBOUNCE_MS)
}

function createLayer(id: number, area: Bounds): Layer {
  const win = new BrowserWindow({
    show: false,
    ...area,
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
  const handle = win.getNativeWindowHandle().readBigUInt64LE(0).toString()
  const layer: Layer = {
    win,
    screen: id,
    area,
    ready: false,
    busy: false,
    awake: false,
    crashes: [],
    handle
  }
  // Échelles différentes entre écrans : second essai une fois la fenêtre au bon endroit.
  if (!sameRect(win.getBounds(), area)) win.setBounds(area)
  win.setAlwaysOnTop(true, 'screen-saver') // au-dessus d'une fenêtre plein écran
  win.setIgnoreMouseEvents(true, { forward: true })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.on('blur', () => setTimeout(() => lostFocus(layer) && clickedAway?.(), 0))
  // Dev : la console du calque (relevé des images perdues, erreurs) recopiée dans le terminal.
  if (!app.isPackaged) {
    win.webContents.on('console-message', ({ level, message }) => {
      console.log(`[calque ${id}] ${level} : ${message}`)
    })
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return
    layer.ready = false
    win.setIgnoreMouseEvents(true, { forward: true })
    if (keyboard === layer) releaseFocus(false)
    const now = Date.now()
    layer.crashes = [...layer.crashes.filter((at) => now - at < CRASH_WINDOW_MS), now]
    if (layer.crashes.length > CRASH_LIMIT) {
      console.error(`[photon] calque du compagnon arrêté (${reason}), trop de plantages : abandon`)
      win.hide()
      return
    }
    console.error(`[photon] calque du compagnon arrêté (${reason}), rechargement`)
    win.webContents.reload()
  })
  win.webContents.on('did-finish-load', () => {
    if (win.isDestroyed()) return
    layer.ready = true
    const info: CompanionLayer = { screen: id, area }
    win.webContents.send('companion:layer', info)
    win.webContents.send('companion:look', look())
    if (lastWorld) win.webContents.send('companion:world', lastWorld)
    if (bubble) win.webContents.send('companion:bubble', bubble)
    if (music) win.webContents.send('companion:music', music)
    // Calque rechargé alors qu'il avait le corps : celui-ci est perdu, il réapparaît.
    if (owner?.screen === id && owner.sent) owner = { screen: id, snapshot: null, sent: false }
    syncLayers()
    deliver()
    spawn()
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void win.loadURL(`${devUrl}/companion.html`)
  else void win.loadFile(join(__dirname, '../renderer/companion.html'))
  return layer
}

// Une autre app (ni un calque, ni Photon) passe au premier plan (life.ts).
let activeWindow: string | null = null
let activeListener: ((handle: string) => void) | null = null
export const onActiveWindow = (listener: (handle: string) => void): void => {
  activeListener = listener
}

function receiveWorld(next: CompanionWorld): void {
  lastWorld = next
  if (next.active && next.active !== activeWindow && !BrowserWindow.getFocusedWindow()) {
    activeWindow = next.active
    activeListener?.(next.active)
  }
  for (const layer of layers)
    layer.busy = next.screens.find((s) => s.id === layer.screen)?.busy ?? false
  syncLayers()
  for (const layer of layers) if (layer.awake) sendWorld(layer)
  spawn()
}

// Une fenêtre de Photon passe devant : Windows n'a qu'un étage « toujours devant », la dernière
// affichée gagne. Les calques reprennent la tête, sinon le compagnon disparaît sous Photon.
function raiseLayers(focused: BrowserWindow): void {
  if (layers.some((l) => l.win === focused)) return
  for (const layer of layers)
    if (!layer.win.isDestroyed() && layer.win.isVisible()) layer.win.moveTop()
}

// Corps posé, endormi ou caché : les autres calques dorment (cachés, ralentis par Chromium). Dès
// qu'il quitte sa place, tous se réveillent : le voisin est prêt avant qu'il n'y arrive.
// Écran en plein écran : calque réveillé ou non, jamais montré (un calque transparent par-dessus
// peut casser l'affichage direct d'un jeu) ; le corps y guette quand même la fin du plein écran.
function syncLayers(): void {
  const away = bodyState === 'moving' || bodyState === 'falling' || bodyState === 'grabbed'
  for (const layer of layers) {
    const { win } = layer
    if (win.isDestroyed()) continue
    const awake = layer.ready && (away || owner?.screen === layer.screen)
    if (awake !== layer.awake) {
      layer.awake = awake
      win.webContents.setBackgroundThrottling(!awake)
      if (awake) sendWorld(layer) // pas tenu au courant pendant son sommeil
    }
    const shown = awake && !layer.busy
    if (shown === win.isVisible()) continue
    if (shown) {
      win.showInactive()
      win.moveTop() // Photon a pu passer devant pendant son sommeil
    } else win.hide()
  }
}

function sendWorld(layer: Layer): void {
  if (lastWorld && layer.ready && !layer.win.isDestroyed())
    layer.win.webContents.send('companion:world', lastWorld)
}

// Apparition : écran de la fenêtre active si elle a un bord visible, sinon celui du curseur.
function spawn(): void {
  if (!spawnPending || !lastWorld || layers.length === 0) return
  const active = lastWorld.platforms.find((p) => p.win !== null && p.win === lastWorld?.active)
  const cursor = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
  const target = layers.find((l) => l.screen === active?.screen) ?? layerOf(cursor)
  if (!target) return
  spawnPending = false
  owner = { screen: target.screen, snapshot: null, sent: false }
  syncLayers()
  deliver()
}

// Envoie le corps au calque propriétaire dès qu'il est chargé.
function deliver(): void {
  if (!owner || owner.sent) return
  const layer = layerOf(owner.screen)
  if (!layer?.ready) return
  owner.sent = true
  layer.win.webContents.send('companion:handoff', owner.snapshot)
}

// Le corps sort de l'écran de son calque : il passe à l'écran le plus proche de son centre.
// Même calque (aucun écran au-delà) : il y réapparaît, sinon il reviendrait sans fin.
function handoff(from: Layer, snapshot: BodySnapshot): void {
  if (owner?.screen !== from.screen) return // calque qui n'a plus le corps : message en retard
  const display = screen.getDisplayNearestPoint({
    x: Math.round(snapshot.x),
    y: Math.round(snapshot.y - diameter() / 2)
  })
  const target = layerOf(display.id) ?? from
  owner = { screen: target.screen, snapshot: target === from ? null : snapshot, sent: false }
  for (const layer of layers)
    if (layer !== target && layer.ready) layer.win.webContents.send('companion:leave')
  syncLayers()
  deliver()
  if (keyboard === from && target !== from) takeKeyboard(target) // la bulle suit le corps
}

function registerChannels(): void {
  const on = (channel: string, run: (layer: Layer, ...args: unknown[]) => void): void => {
    ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
      const layer = senderLayer(event.sender)
      if (layer) run(layer, ...args)
    })
  }
  on('companion:hover', (layer, inside) => {
    layer.win.setIgnoreMouseEvents(inside !== true, { forward: true })
    if (inside === true) armClick(layer.handle) // sinon Windows peut avaler l'appui du bouton
  })
  on('companion:body', (layer, raw) => {
    const body = parseBody(raw)
    if (!body || owner?.screen !== layer.screen) return
    bodyState = body.state
    syncLayers()
    world?.setBody(body)
  })
  on('companion:handoff', (layer, raw) => {
    const snapshot = parseSnapshot(raw)
    if (snapshot) handoff(layer, snapshot)
  })
  // Clic dans la bulle d'un calque qui n'a pas le clavier ; false : il le rend.
  on('companion:focus', (layer, want) => {
    if (want === true && isBodyLayer(layer)) takeKeyboard(layer)
    else if (want === false && keyboard === layer) releaseFocus(true)
  })
}

const isBodyLayer = (layer: Layer): boolean => owner?.sent === true && owner.screen === layer.screen

// Canal du cerveau (brain.ts) : seulement depuis le calque qui porte le corps et sa bulle.
export function onBodyLayer(channel: string, run: (...args: unknown[]) => void): void {
  ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
    const layer = senderLayer(event.sender)
    if (layer && isBodyLayer(layer)) run(...args)
  })
}

// Capture de l'écran sans le compagnon, sa bulle ni ses repères : Windows retire les calques de
// l'image le temps de la prendre. Jamais en permanence : il doit rester visible dans une vidéo.
export async function withoutLayers<T>(run: () => Promise<T>): Promise<T> {
  const protect = (on: boolean): void => {
    for (const { win } of layers) if (!win.isDestroyed()) win.setContentProtection(on)
  }
  protect(true)
  try {
    await new Promise((resolve) => setTimeout(resolve, PROTECT_MS))
    return await run()
  } finally {
    protect(false)
  }
}

// État de la bulle : à tous les calques prêts (seul celui du corps l'affiche), gardé pour un
// calque qui se charge plus tard.
export function showBubble(state: CompanionBubble): void {
  bubble = state
  broadcast('companion:bubble', state)
}

// V5 · musique de Photon (casque, danse) : à tous les calques, gardée pour un calque qui se charge.
export function setCompanionMusic(next: CompanionMusic): void {
  music = next
  broadcast('companion:music', next)
}

// V5 · page du calque qui porte le corps : seule autorisée à écouter le son du PC (groove.ts).
export function isBodyContents(contents: WebContents): boolean {
  const layer = senderLayer(contents)
  return layer !== undefined && isBodyLayer(layer)
}

// Message au seul calque du corps (companion:summon). false : pas de corps affiché.
export function sendBodyLayer(channel: string, payload?: unknown): boolean {
  const layer = bodyLayer()
  if (!layer) return false
  layer.win.webContents.send(channel, payload)
  return true
}

// Corps affiché quelque part (ni caché 1 h, ni écran en plein écran) : la bulle peut se montrer.
export const bodyShown = (): boolean => bodyLayer() !== undefined && bodyState !== 'hidden'

function bodyLayer(): Layer | undefined {
  const layer = owner?.sent ? layerOf(owner.screen) : undefined
  return layer?.ready && !layer.busy && !layer.win.isDestroyed() ? layer : undefined
}

// --- Clavier ---

// Le calque du corps prend le clavier (raccourci, clic sur le corps, menu Parler). Possible parce
// que Photon vient de recevoir l'action de l'utilisateur. false : pas de corps affiché.
export function focusBodyLayer(): boolean {
  const layer = bodyLayer()
  if (!layer) return false
  takeKeyboard(layer)
  return true
}

export const hasKeyboard = (): boolean => keyboard !== null

// Fenêtre active avant que la bulle prenne le clavier (outil capture) ; null : bulle sans clavier.
export const windowBeforeBubble = (): string | null => restoreTo

// Electron (setFocusable sous Windows) remet aussi la fenêtre dans la barre des tâches et donne
// le premier plan à la fenêtre du dessous : on retire le bouton, puis le calque prend le focus.
function takeKeyboard(layer: Layer): void {
  if (layer.win.isDestroyed()) return
  if (!keyboard) restoreTo = foreignActive()
  else if (keyboard !== layer && !keyboard.win.isDestroyed()) keyboard.win.setFocusable(false)
  keyboard = layer
  if (!layer.win.isFocusable()) {
    layer.win.setFocusable(true)
    layer.win.setSkipTaskbar(true)
  }
  layer.win.focus()
  setTimeout(() => {
    if (keyboard === layer && !layer.win.isDestroyed() && !layer.win.isFocused()) lostFocus(layer)
  }, FOCUS_CHECK_MS)
}

// Fenêtre active d'avant, si ce n'est pas un calque.
function foreignActive(): string | null {
  const active = lastWorld?.active ?? null
  return active && !layers.some((l) => l.handle === active) ? active : null
}

// Bulle fermée : le calque redevient inactivable ; restore : le focus revient à la fenêtre d'avant
// (si le calque l'avait encore). Après setFocusable, qui donne le premier plan à la fenêtre du
// dessous : sinon celle-ci le reprendrait.
export function releaseFocus(restore: boolean): void {
  const layer = keyboard
  const target = restoreTo
  keyboard = null
  restoreTo = null
  if (!layer || layer.win.isDestroyed()) return
  const focused = layer.win.isFocused()
  layer.win.setFocusable(false)
  if (restore && focused && target) void activate(target)
}

// L'utilisateur a cliqué ailleurs : inactivable, rien à rendre. Si c'est une fenêtre de Photon,
// elle reprend le focus que setFocusable vient de donner à la fenêtre du dessous.
// true : le calque avait le clavier et l'a perdu (clic ailleurs, autre fenêtre activée).
function lostFocus(layer: Layer): boolean {
  if (keyboard !== layer || layer.win.isDestroyed() || layer.win.isFocused()) return false
  const other = BrowserWindow.getFocusedWindow()
  releaseFocus(false)
  if (other && other !== layer.win && !other.isDestroyed() && !layers.some((l) => l.win === other))
    other.focus()
  return true
}

// Clic hors de la bulle qui avait le clavier (brain.ts la ferme).
let clickedAway: (() => void) | null = null
export const onClickAway = (next: () => void): void => {
  clickedAway = next
}

function senderLayer(sender: WebContents): Layer | undefined {
  return layers.find((l) => !l.win.isDestroyed() && l.win.webContents === sender)
}

const layerOf = (id: number): Layer | undefined => layers.find((l) => l.screen === id)

function broadcast(channel: string, payload: unknown): void {
  for (const layer of layers)
    if (layer.ready && !layer.win.isDestroyed()) layer.win.webContents.send(channel, payload)
}

// Mesure du budget (SPEC › Budget de performances) : processeur des calques, en dev seulement.
function logMetrics(): void {
  const pids = layers
    .filter((l) => !l.win.isDestroyed())
    .map((l) => l.win.webContents.getOSProcessId())
  const cpu = app
    .getAppMetrics()
    .filter((metric) => pids.includes(metric.pid))
    .reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0)
  console.log(`[photon] compagnon : CPU ${cpu.toFixed(1)} %`)
}

// Messages des calques : rien n'est cru sans contrôle.
const isCoord = (v: unknown): v is number =>
  typeof v === 'number' && isFinite(v) && Math.abs(v) < MAX_COORD
const isId = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && v.length <= MAX_ID)

function parseBody(raw: unknown): CompanionBody | null {
  if (typeof raw !== 'object' || raw === null) return null
  const v = raw as Record<string, unknown>
  if (!STATES.includes(v.state as BodyState) || !isId(v.perch)) return null
  if (!isCoord(v.x) || !isCoord(v.y)) return null
  return { state: v.state as BodyState, perch: v.perch, x: v.x, y: v.y }
}

function parseSnapshot(raw: unknown): BodySnapshot | null {
  const body = parseBody(raw)
  if (!body) return null
  const v = raw as Record<string, unknown>
  if (!isCoord(v.vx) || !isCoord(v.vy) || !isId(v.target)) return null
  const until = v.hiddenUntil
  const hiddenUntil =
    until === null ? null : typeof until === 'number' && isFinite(until) ? until : undefined
  if (hiddenUntil === undefined) return null
  const away = v.away === true
  const snapshot = { ...body, vx: v.vx, vy: v.vy, target: v.target, hiddenUntil, away }
  const move = parseMove(v.move)
  return move ? { ...snapshot, move } : snapshot
}

// Déplacement en cours : petit objet plat de nombres finis et de courtes chaînes, sinon retiré.
function parseMove(raw: unknown): BodyMove | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const entries = Object.entries(raw)
  if (entries.length > MAX_MOVE_KEYS) return null
  const flat = entries.every(
    ([, value]) =>
      (typeof value === 'number' && isFinite(value)) ||
      (typeof value === 'string' && value.length <= MAX_MOVE_TEXT)
  )
  return flat ? (Object.fromEntries(entries) as unknown as BodyMove) : null
}

const sameRect = (a: Bounds, b: Bounds): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
