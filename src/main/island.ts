// Îlot : petite pilule toujours visible en haut de l'écran, façon Dynamic Island (optionnel,
// désactivé par défaut). Une fenêtre transparente par écran visé, jamais active (elle ne vole pas
// le clavier), créée à l'activation puis seulement déplacée, montrée ou cachée. Les zones vides
// laissent passer la souris. Un tour toutes les 2 s relit apps en plein écran et musique ; la
// fenêtre ne reçoit un nouvel état que s'il a changé (l'heure et le minuteur tournent chez elle).
import {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  type Display,
  type IpcMainEvent,
  type Rectangle,
  type WebContents
} from 'electron'
import { join } from 'node:path'
import { MUSIC_SERVICES, type MusicService, type MusicTrack, type ToastLook } from '../shared/api'
import { daysUntil } from '../shared/days'
import {
  activityMs,
  islandRule,
  parseActivity,
  type IslandActivity,
  type IslandShown,
  type IslandView
} from '../shared/island'
import type { IslandRule } from '../shared/model'
import { calendar } from './calendar'
import { data } from './data'
import { islandMusic, simulatedTrack } from './islandMusic'
import { musicAvailable, musicControl, musicState } from './music'
import { pomodoro } from './pomodoro'
import { screenApps, type ScreenApps } from './screens'
import { addMirror, send, toggleWindow } from './window'
import { syncWave } from './wave' // --- wave ---
// --- bar ---
import { parseBarPatch } from '../shared/bar'
import { barMode, barWindowOn, dockMode, islandDisplays } from './barLayout'
import { syncGlass } from './islandGlass' // --- glass ---

// Pilule + carte ouverte + ombres. La fenêtre reste à cette taille : seul son contenu s'anime.
const SIZE = { width: 460, height: 260 }
const TICK_MS = 2000
const NATIVE_WAIT_MS = 1500
const COUNTDOWN_DAYS = 7
const NEXT_EVENT_MS = 24 * 3600_000
const MUSIC_COMMANDS = new Set(['toggle', 'next', 'previous'])

interface Slot {
  win: BrowserWindow
  display: number // id de l'écran où elle est posée
  rule: IslandRule
  sent: string // dernier état envoyé (JSON) : rien n'est renvoyé s'il n'a pas changé
}

let main: BrowserWindow | undefined
const slots: Slot[] = []
let look: ToastLook | null = null
let timer: NodeJS.Timeout | undefined
let ticking = false
let quitting = false // Photon quitte : ses fenêtres vont être détruites, plus de tour
let apps: ScreenApps = { fullscreen: new Map(), front: null }
let base: Omit<IslandView, 'mode' | 'activity'> | null = null
let musicService: MusicService | null = null
let musicTrack: MusicTrack | null = null // morceau complet (pochette, position) : src/main/islandMusic.ts
// Activités en cours, la plus récente en dernier.
const activities = new Map<string, { shown: IslandShown; timer?: NodeJS.Timeout }>()
let nextActivity = 1

const settings = () => data.settings.island

// Démarrage : branché une fois, la fenêtre de Photon sert à cacher l'îlot sous Photon plein écran.
export function startIsland(photon: BrowserWindow): void {
  main = photon
  app.on('before-quit', () => {
    quitting = true
    clearInterval(timer)
  })
  photon.on('show', render)
  photon.on('hide', render)
  const replace = (): void => void (settings().enabled && tick())
  screen.on('display-added', replace)
  screen.on('display-removed', replace)
  screen.on('display-metrics-changed', replace)
  const on = (channel: string, run: (slot: Slot, ...args: unknown[]) => void): void => {
    ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
      const slot = slots.find((s) => !s.win.isDestroyed() && s.win.webContents === event.sender)
      if (slot) run(slot, ...args)
    })
  }
  on('island:hover', (slot, inside) => {
    slot.win.setIgnoreMouseEvents(inside !== true, { forward: true })
    if (inside === true) void tick() // carte fraîche à l'ouverture
  })
  on('island:open', () => toggleWindow())
  on('island:music', (_slot, command) => {
    if (!musicService || typeof command !== 'string' || !MUSIC_COMMANDS.has(command)) return
    void musicControl(musicService, command).then(() => setTimeout(() => void tick(), 300))
  })
  // --- bar --- geste fait dans la barre : la fenêtre de Photon l'enregistre (seule à écrire le profil)
  on('island:barPatch', (_slot, raw) => {
    const patch = parseBarPatch(raw)
    if (patch) send('photon:barPatch', patch)
  })
  syncIsland()
}

// Réglages changés (ou démarrage) : crée, place ou retire les fenêtres.
export function syncIsland(): void {
  if (!main) return
  if (!settings().enabled) {
    clearInterval(timer)
    timer = undefined
    for (const slot of slots.splice(0)) slot.win.destroy()
    for (const { timer: t } of activities.values()) clearTimeout(t)
    activities.clear()
    base = null // réactivé : pas d'ancien contenu affiché avant le premier tour
    syncWave(null) // --- wave ---
    return
  }
  timer ??= setInterval(() => void tick(), TICK_MS)
  for (const slot of slots) slot.sent = '' // forme, contenu… : renvoyés
  void tick()
}

// Pilule centrée en haut de la zone utile (sous une barre des tâches posée en haut), ou barre
// sur tout le bord (src/main/barLayout.ts).
function boundsOn(display: Display): Rectangle {
  if (barMode()) return barWindowOn(display) // --- bar ---
  const area = display.workArea
  const { shape, offset } = settings()
  return {
    x: area.x + Math.round((area.width - SIZE.width) / 2),
    y: area.y + (shape === 'notch' ? 0 : Math.min(offset, area.height - SIZE.height)),
    ...SIZE
  }
}

// Entre deux écrans d'échelles différentes, Electron calcule la taille avec l'échelle de l'écran
// de départ au premier essai : second essai une fois la fenêtre sur le bon écran (src/main/window.ts).
function moveTo(win: BrowserWindow, target: Rectangle): void {
  const same = (a: Rectangle): boolean =>
    a.x === target.x && a.y === target.y && a.width === target.width && a.height === target.height
  if (same(win.getBounds())) return
  win.setBounds(target)
  if (!same(win.getBounds())) win.setBounds(target)
}

function createSlot(display: Display): Slot {
  const win = new BrowserWindow({
    show: false,
    ...boundsOn(display),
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
      preload: join(__dirname, '../preload/island.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })
  const slot: Slot = { win, display: display.id, rule: 'hide', sent: '' }
  win.setAlwaysOnTop(true, 'screen-saver') // au-dessus des fenêtres « toujours devant »
  win.setIgnoreMouseEvents(true, { forward: true })
  addMirror(win.webContents) // --- bar --- widgets de la barre : window.photon, comme sur le bureau
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return
    win.webContents.reload() // seul cas de rechargement
  })
  win.webContents.on('did-finish-load', () => {
    if (look) win.webContents.send('island:look', look)
    slot.sent = ''
    render()
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void win.loadURL(`${devUrl}/island.html`)
  else void win.loadFile(join(__dirname, '../renderer/island.html'))
  return slot
}

// Autant de fenêtres que d'écrans visés ; une fenêtre en trop est détruite, une existante est
// déplacée (jamais rechargée) : l'îlot qui suit la souris change d'écran sans chargement.
function place(): void {
  const wanted = islandDisplays()
  while (slots.length > wanted.length) slots.pop()?.win.destroy()
  wanted.forEach((display, i) => {
    const slot = slots[i] ?? (slots[i] = createSlot(display))
    slot.display = display.id
    moveTo(slot.win, boundsOn(display))
    syncGlass(slot.win, display) // --- glass ---
  })
}

async function tick(): Promise<void> {
  if (ticking || quitting || !settings().enabled) return
  ticking = true
  try {
    place()
    apps = await screenApps(NATIVE_WAIT_MS)
    if (quitting || !settings().enabled) return
    place() // l'outil a pu répondre après un changement d'écrans
    const { apps: rules, fullscreen } = settings()
    for (const slot of slots) {
      const front = apps.front?.display === slot.display ? apps.front.exe : undefined
      slot.rule = islandRule({ apps: rules, fullscreen }, apps.fullscreen.get(slot.display), front)
    }
    const music = slots.some((s) => s.rule !== 'hide') ? await readMusic() : null
    base = {
      shape: settings().shape,
      show: settings().show,
      still: data.settings.reduceMotion,
      music,
      pomodoro: pomodoro(),
      countdown: nearestCountdown(new Date()),
      next: nextEvent(Date.now()),
      image: settings().image && `photon://images/${settings().image}`, // --- actions ---
      // --- bar ---
      layout: dockMode() ? 'dock' : barMode() ? 'bar' : 'island',
      dockLook: settings().dockLook,
      dockGlass: settings().dockTint
        ? `color-mix(in srgb, ${settings().dockTint} ${Math.round(settings().dockOpacity * 100)}%, transparent)`
        : '',
      edge: settings().edge,
      height: settings().height,
      autoHide: settings().autoHide,
      ...islandMusic(music && musicTrack, musicService)
    }
    render()
  } finally {
    ticking = false
  }
}

// Musique en cours : le service qui joue, sinon le premier qui a un morceau.
async function readMusic(): Promise<IslandView['music']> {
  const fake = simulatedTrack() // menu Debug
  if (fake) {
    musicService = null
    musicTrack = fake
    return { title: fake.title, artist: fake.artist, playing: fake.playing }
  }
  let found: {
    service: MusicService
    track: NonNullable<IslandView['music']>
    full: MusicTrack
  } | null = null
  for (const service of Object.keys(MUSIC_SERVICES) as MusicService[]) {
    if (!musicAvailable(service)) continue
    const { track } = await musicState(service).catch(() => ({ track: null }))
    if (!track || track.artist === 'Publicité') continue
    const entry = {
      service,
      track: { title: track.title, artist: track.artist, playing: track.playing },
      full: track
    }
    if (track.playing) {
      found = entry
      break
    }
    found ??= entry
  }
  musicService = found?.service ?? null
  musicTrack = found?.full ?? null
  return found?.track ?? null
}

// Widget Compte à rebours le plus proche, dans les 7 jours.
function nearestCountdown(now: Date): IslandView['countdown'] {
  let best: IslandView['countdown'] = null
  for (const widget of data.profile.widgets) {
    if (widget.type !== 'countdown') continue
    const { date, title } = widget.settings
    const days = typeof date === 'string' ? daysUntil(date, now) : null
    if (days === null || days < 0 || days > COUNTDOWN_DAYS || (best && best.days <= days)) continue
    best = { title: typeof title === 'string' ? title : '', days }
  }
  return best
}

// Prochain événement des widgets Agenda (cache seulement, aucun appel réseau), dans les 24 h.
function nextEvent(now: number): IslandView['next'] {
  let best: IslandView['next'] = null
  for (const widget of data.profile.widgets) {
    if (widget.type !== 'calendar') continue
    const event = calendar(widget.settings['url'])?.events.find((e) => e.start > now)
    if (event && event.start - now <= NEXT_EVENT_MS && (!best || event.start < best.start))
      best = { title: event.title, start: event.start, allDay: event.allDay }
  }
  return best
}

// Photon ouvert en plein écran : l'îlot de cet écran s'efface (il couvrirait son en-tête).
function photonDisplay(): number | null {
  if (!main || main.isDestroyed() || !main.isVisible() || data.settings.mode !== 'fullscreen')
    return null
  return screen.getDisplayMatching(main.getBounds()).id
}

function render(): void {
  if (!base) return
  const covered = photonDisplay()
  const activity = [...activities.values()].at(-1)?.shown ?? null
  for (const slot of slots) {
    if (slot.win.isDestroyed() || slot.win.webContents.isLoading()) continue
    const rule = slot.display === covered ? 'hide' : slot.rule
    if (rule === 'hide') {
      if (slot.win.isVisible()) {
        slot.win.setIgnoreMouseEvents(true, { forward: true })
        slot.win.hide()
      }
      continue
    }
    const view: IslandView = { ...base, mode: rule, activity }
    const json = JSON.stringify(view)
    if (json !== slot.sent) {
      slot.sent = json
      slot.win.webContents.send('island:view', view)
    }
    if (!slot.win.isVisible()) slot.win.showInactive()
  }
  // --- wave ---
  const pills = slots.filter((s) => s.rule === 'show' && s.display !== covered)
  syncWave(
    pills.length > 0
      ? {
          service: base.music?.playing ? musicService : null,
          send: (wave) => {
            for (const s of pills)
              if (!s.win.isDestroyed() && s.win.isVisible())
                s.win.webContents.send('island:wave', wave)
          }
        }
      : null
  )
}

// Thème envoyé par l'interface, déjà contrôlé par src/main/toast.ts.
export function setIslandLook(next: ToastLook): void {
  look = next
  for (const slot of slots)
    if (!slot.win.isDestroyed()) slot.win.webContents.send('island:look', look)
}

// --- Contrat pour les autres fonctions de Photon ---
// Montre une activité dans l'îlot (même id = mise à jour). false : îlot désactivé ou caché
// partout (plein écran, Photon ouvert…) : l'appelant se rabat sur une notification.
export function showIslandActivity(activity: IslandActivity): boolean {
  const covered = photonDisplay()
  const visible = slots.some((s) => s.rule === 'show' && s.display !== covered)
  if (!settings().enabled || !visible) return false
  const fallback = `activity-${nextActivity++}`
  const shown = parseActivity(activity, fallback)
  if (!shown) return false
  clearTimeout(activities.get(shown.id)?.timer)
  activities.delete(shown.id) // remise en dernier : la plus récente s'affiche
  // Sans id, l'appelant ne pourrait jamais la retirer : sticky ignoré.
  const timer =
    activity.sticky === true && shown.id !== fallback
      ? undefined
      : setTimeout(() => hideIslandActivity(shown.id), activityMs(activity.durationMs))
  activities.set(shown.id, { shown, timer })
  render()
  return true
}

export function hideIslandActivity(id: string): void {
  const entry = activities.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  activities.delete(id)
  render()
}

// --- actions ---
// Pour src/main/islandActions.ts : expéditeur légitime, et lecteur affiché par l'îlot.
export const isIslandSender = (sender: WebContents): boolean =>
  slots.some((s) => !s.win.isDestroyed() && s.win.webContents === sender)

export const islandPlayer = (): { service: MusicService; playing: boolean } | null =>
  musicService && base?.music ? { service: musicService, playing: base.music.playing } : null

// --- bar ---
// Après chaque enregistrement (profil, thème, réglages) : les widgets de la barre suivent.
export function refreshBar(): void {
  for (const slot of slots)
    if (!slot.win.isDestroyed() && !slot.win.webContents.isLoading())
      slot.win.webContents.send('island:state', { ...data })
}

// --- taskbar ---
// Pour src/main/taskbar.ts : apps de la barre des tâches envoyées à chaque îlot.
export function sendIslands(channel: string, payload: unknown): void {
  for (const slot of slots) if (!slot.win.isDestroyed()) slot.win.webContents.send(channel, payload)
}
