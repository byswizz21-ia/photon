// Barre des tâches : la barre de Photon remplace celle de Windows (Réglages › Barre des tâches,
// coupé par défaut). La barre de Windows est cachée sur tous les écrans et la place de celle de
// Photon réservée (les fenêtres agrandies ne passent pas dessous) ; elle revient quand l'option est
// coupée, quand Photon quitte ou plante (l'outil natif surveille Photon), au démarrage si l'option
// est coupée, et par le raccourci de secours Ctrl+Alt+Maj+R. Apps épinglées et ouvertes envoyées
// à l'îlot à chaque changement signalé par Windows (aucune scrutation).
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  screen,
  shell,
  type IpcMainEvent
} from 'electron'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '../shared/model'
import {
  groupApps,
  isPinnable,
  MAX_PINNED,
  parseWindowList,
  workAreaWith,
  type PinnedApp,
  type TaskbarApp,
  type WindowList
} from '../shared/taskbar'
import { barRects, dockMode } from './barLayout'
import { data } from './data'
import { isIslandSender, sendIslands } from './island'
import { nativeTool } from './native'
import { fileIcon, launch } from './system'
import source from './taskbar.cs?raw'
import { startTray, syncTray } from './notifyArea'

const RESCUE = 'Control+Alt+Shift+R'
const WAIT_MS = 25_000 // attente d'un changement par tour (l'outil répond null au bout)
const RETRY_MS = 5_000
const STARTUP_MS = 5_000 // rétablissement au démarrage : après la mise en route, pas pendant

// Deux outils : « next » bloque le sien jusqu'au prochain changement, les clics passent par l'autre.
const events = nativeTool(source, 'Photon.Taskbar')
const control = nativeTool(source, 'Photon.Taskbar')

let hidden = false // barre de Windows cachée par Photon
let lastHide: string | null = null // dernier compte rendu (le journal ne le répète pas)
let applied = '' // zones de travail envoyées au dernier « hide »
let preview = false // menu Debug : apps dans l'îlot sans cacher la barre de Windows
let looping = false
let list: WindowList | null = null
let apps: TaskbarApp[] | null = null // null : pas de barre des tâches dans l'îlot
let order: string[] = [] // apps ouvertes non épinglées, dans leur ordre d'apparition
let publishing = Promise.resolve()
let applying = Promise.resolve()
const icons = new Map<string, Promise<string>>()
const targets = new Map<string, string>() // raccourci .lnk → exe visé
let actions: { update(patch: Partial<Settings>): void; open(settings: boolean): void }

const taskbar = (): Settings['island']['taskbar'] => data.settings.island.taskbar
export const replacing = (): boolean => data.settings.island.enabled && taskbar().replace
// Dock : apps épinglées et ouvertes dedans, sans cacher la barre de Windows.
const wanted = (): boolean => replacing() || preview || dockMode()
let trialUntil = 0 // menu Debug : barre de Windows cachée quelques secondes
const hiding = (): boolean => replacing() || Date.now() < trialUntil
const delay = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

export function startTaskbar(win: BrowserWindow, next: typeof actions): void {
  actions = next
  startTray()
  const restore = (): void => void (hidden && showBar())
  app.on('before-quit', restore)
  app.on('will-quit', restore)
  win.on('session-end', restore) // arrêt de Windows, fin de session
  process.on('uncaughtExceptionMonitor', restore) // ne change rien au plantage lui-même
  // Dernier recours (l'outil, qui surveille Photon, le fait aussi) : la commande part avant la fin.
  process.on('exit', () => void (hidden && control.send('show')))
  const replace = (): void => void (hidden && apply())
  screen.on('display-added', replace)
  screen.on('display-removed', replace)
  screen.on('display-metrics-changed', replace)
  const on = (channel: string, run: (...args: unknown[]) => void): void => {
    ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
      if (isIslandSender(event.sender)) run(...args)
    })
  }
  ipcMain.handle('island:taskbar', (event) => (isIslandSender(event.sender) ? apps : null))
  on('island:tb-click', (id, middle) => void click(id, middle === true))
  on('island:tb-window', (hwnd) => void focusWindow(hwnd))
  on('island:tb-start', () => void control.send('start'))
  on('island:tb-menu', startMenu)
  on('island:tb-app-menu', appMenu)
  syncTaskbar()
  // Plantage précédent pendant que la barre de Windows était cachée : elle revient. Pas pour une
  // instance de test (npm run dev:test) : elle ré-afficherait la barre que le vrai Photon cache.
  if (!replacing() && !process.argv.includes('--photon-debug'))
    setTimeout(() => void apply(), STARTUP_MS)
}

// Réglages changés (ou démarrage).
export function syncTaskbar(): void {
  if (replacing()) {
    if (!globalShortcut.isRegistered(RESCUE) && !globalShortcut.register(RESCUE, rescue))
      console.warn('[photon] raccourci de secours de la barre des tâches pris par une autre app')
  } else if (globalShortcut.isRegistered(RESCUE)) globalShortcut.unregister(RESCUE)
  // Barre cachée : hauteur, bord ou auto-masquage changés → nouvelles zones de travail.
  if (hiding() !== hidden || (hidden && areas() !== applied)) void apply()
  if (wanted() && !looping) void loop()
  syncTray(replacing()) // barre de Windows remplacée : sa zone de notification aussi
  void publish()
}

// Cache ou rétablit la barre de Windows selon le réglage ; une seule demande à la fois.
function apply(): Promise<void> {
  applying = applying.then(async () => {
    if (hiding()) await hideBar()
    else await showBar()
  })
  return applying
}

// Zone de travail voulue pour chaque écran, en pixels physiques : « L,T,R,B,l,t,r,b;… ».
function areas(): string {
  const bars = barRects()
  return screen
    .getAllDisplays()
    .map((display) => {
      const monitor = screen.dipToScreenRect(null, display.bounds)
      const own = bars
        .filter((bar) => bar.displayId === display.id)
        .map((bar) => screen.dipToScreenRect(null, bar.rect))
      const work = workAreaWith(monitor, own)
      const edges = (b: typeof monitor): number[] => [b.x, b.y, b.x + b.width, b.y + b.height]
      return [...edges(monitor), ...edges(work)].join(',')
    })
    .join(';')
}

async function hideBar(): Promise<void> {
  applied = areas()
  const reply = await control.send(`hide ${process.pid} ${applied}`)
  hidden = reply !== null && reply.includes('"hidden":true')
  if (hidden && !reply?.includes('"guard":true')) {
    // Sans gardien, un plantage la laisserait cachée : on ne prend pas le risque.
    console.warn(
      `[photon] gardien de la barre impossible à lancer, barre de Windows gardée : ${reply}`
    )
    await showBar()
    return
  }
  if (reply !== lastHide) console.log(`[photon] barre de Windows cachée : ${reply}`)
  lastHide = reply
}

async function showBar(): Promise<void> {
  lastHide = null
  const was = hidden
  hidden = false
  // Rien de caché par cette session (démarrage) : l'outil ne touche à rien si tout est visible.
  await control.send('show')
  // Vérifiée : une barre encore cachée → une seconde demande.
  let state = await control.send('state')
  if (!allVisible(state)) {
    await control.send('show')
    state = await control.send('state')
  }
  if (was || !allVisible(state)) console.log(`[photon] barre de Windows rétablie : ${state}`)
  if (!wanted()) control.stop() // après la réponse : jamais tué pendant qu'il rétablit
}

// Réponse de « state » : toutes les barres de Windows visibles ?
function allVisible(state: string | null): boolean {
  try {
    const visible = (JSON.parse(state ?? 'null') as { visible?: unknown } | null)?.visible
    return Array.isArray(visible) && visible.length > 0 && visible.every((v) => v === true)
  } catch {
    return false
  }
}

// Raccourci de secours, menu du bouton Démarrer : option coupée, barre de Windows rétablie.
// Aussi dans le menu Debug (même chemin que le raccourci).
export function rescue(): void {
  void showBar()
  const island = data.settings.island
  actions.update({ island: { ...island, taskbar: { ...island.taskbar, replace: false } } })
}

// --- Apps ---

async function loop(): Promise<void> {
  looping = true
  let watching = false
  while (wanted()) {
    if (!watching) watching = (await events.send(`watch ${process.pid}`)) !== null
    const reply = watching ? await events.send(`next ${WAIT_MS}`, WAIT_MS + 5_000) : null
    if (reply === null) {
      watching = false // tué ou tombé : la commande suivante le relance
      await delay(RETRY_MS)
      continue
    }
    const next = parseWindowList(reply)
    if (next) {
      list = next
      void publish()
    }
  }
  events.stop()
  list = null
  looping = false
  void publish()
}

function pinnedApps(): PinnedApp[] {
  return taskbar().pinned.map((path) => {
    if (!path.toLowerCase().endsWith('.lnk')) return { path, exe: path }
    let exe = targets.get(path)
    if (exe === undefined) {
      try {
        const { target } = shell.readShortcutLink(path)
        exe = target.toLowerCase().endsWith('.exe') ? target : ''
      } catch {
        exe = '' // raccourci illisible ou d'app Store : jamais relié à une fenêtre
      }
      targets.set(path, exe)
    }
    return { path, exe }
  })
}

function iconOf(path: string): Promise<string> {
  let icon = icons.get(path)
  if (!icon) {
    icon = fileIcon(path).then((url) => url ?? '')
    icons.set(path, icon)
  }
  return icon
}

// Liste envoyée aux îlots ; une seule mise à jour à la fois, la dernière gagne.
function publish(): Promise<void> {
  publishing = publishing.then(async () => {
    if (!wanted() || !list) apps = null
    else {
      const grouped = groupApps(list, pinnedApps(), process.pid, order)
      order = grouped.order
      apps = await Promise.all(
        grouped.apps.map(async (a) => ({ ...a, icon: await iconOf(a.path) }))
      )
    }
    sendIslands('island:taskbar', apps)
  })
  return publishing
}

// Clic gauche : lance l'app, l'active, ou la réduit si elle est déjà au premier plan.
// Clic milieu : nouvelle instance.
async function click(id: unknown, middle: boolean): Promise<void> {
  const target = apps?.find((a) => a.id === id)
  if (!target) return
  if (middle || target.windows.length === 0) {
    await launch(target.path)
    return
  }
  const front = target.windows.find((w) => w.hwnd === list?.fg) ?? target.windows[0]
  if (front) await control.send(`click ${front.hwnd}`)
}

async function focusWindow(hwnd: unknown): Promise<void> {
  if (apps?.some((a) => a.windows.some((w) => w.hwnd === hwnd)))
    await control.send(`click ${String(hwnd)}`)
}

function startMenu(): void {
  Menu.buildFromTemplate([
    { label: 'Ouvrir Photon', click: () => actions.open(false) },
    { label: 'Réglages de la barre', click: () => actions.open(true) },
    { type: 'separator' },
    { label: 'Rétablir la barre des tâches de Windows', click: rescue }
  ]).popup()
}

// Clic droit sur une app : épingler ou détacher (comme la barre de Windows), nouvelle fenêtre,
// fermer ses fenêtres.
function appMenu(id: unknown): void {
  const target = apps?.find((a) => a.id === id)
  if (!target) return
  const { pinned } = taskbar()
  const pin = (next: string[]): void => {
    const island = data.settings.island
    actions.update({ island: { ...island, taskbar: { ...island.taskbar, pinned: next } } })
  }
  const canPin = isPinnable(target.path) && pinned.length < MAX_PINNED
  Menu.buildFromTemplate([
    { label: target.name, enabled: false },
    { type: 'separator' },
    { label: 'Nouvelle fenêtre', click: () => void launch(target.path) },
    target.pinned
      ? { label: 'Détacher de la barre', click: () => pin(pinned.filter((p) => p !== target.path)) }
      : {
          label: 'Épingler à la barre',
          enabled: canPin,
          click: () => pin([...pinned, target.path])
        },
    ...(target.windows.length > 0
      ? [
          { type: 'separator' as const },
          {
            label: target.windows.length > 1 ? 'Fermer toutes les fenêtres' : 'Fermer la fenêtre',
            click: () => target.windows.forEach((w) => void control.send(`close ${w.hwnd}`))
          }
        ]
      : [])
  ]).popup()
}

// Réglages › Barre des tâches › « Importer celles de Windows » : raccourcis épinglés à la barre
// de Windows (dossier de l'utilisateur, lecture seule).
export async function windowsPinned(): Promise<string[]> {
  const folder = join(
    app.getPath('appData'),
    'Microsoft',
    'Internet Explorer',
    'Quick Launch',
    'User Pinned',
    'TaskBar'
  )
  const files = await readdir(folder).catch(() => [])
  return files.filter((f) => f.toLowerCase().endsWith('.lnk')).map((f) => join(folder, f))
}

// --- Menu Debug ---
export function debugHideBar(ms: number): void {
  if (replacing()) return
  trialUntil = Date.now() + ms
  void apply()
  setTimeout(() => void apply(), ms + 50)
}

export const debugShowBar = (): void => {
  trialUntil = 0
  hidden = true // force le rétablissement même si cette session ne l'a pas cachée
  void apply()
}

export function debugPreview(): void {
  preview = !preview
  syncTaskbar()
}
