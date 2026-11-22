// Enregistrement d'écran (widget Enregistrer) : un écran ou une fenêtre, le son du PC (loopback
// de Windows) et le micro au choix. Filmé par une fenêtre cachée dédiée, créée au démarrage et
// détruite à la fin : la fenêtre de Photon n'est jamais rechargée ni ralentie. Le fichier est
// écrit sur le disque au fil de l'eau (morceaux d'1 s), jamais gardé en mémoire.
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  screen,
  session,
  shell,
  webContents,
  type IpcMainEvent
} from 'electron'
import { once } from 'node:events'
import { createReadStream, createWriteStream, type WriteStream } from 'node:fs'
import {
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
  type FileHandle
} from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { extname, join } from 'node:path'
import type { RecordOptions, RecordSource, RecordState, Recording } from '../shared/api'
import { RECORD_SHORTCUTS, recordingName } from '../shared/recorder'
import { withDuration } from '../shared/webm'
import { data } from './data'
import { notify } from './notify'
import { registerShortcut, unregisterShortcut } from './shortcut'
import { excludeToastsFromCapture } from './toast'
import { hideWindow, send } from './window'

const PARTITION = 'photon-recorder' // session à part : le flou réglable garde la sienne
const START_MS = 10_000 // source refusée ou introuvable : abandon
const STOP_MS = 2500 // dernier morceau attendu au plus (Photon qui quitte en laisse 3 s)
const MAX_RECENT = 5
const THUMB = { width: 320, height: 180 }

interface Run {
  win: BrowserWindow
  file: WriteStream
  path: string
  source: { id: string; name: string }
  options: RecordOptions
  since: number | null // null : la fenêtre cachée n'a pas encore commencé à filmer
  bytes: number
  ended: Promise<void>
  end: () => void
  stopping: Promise<void> | null
}

let run: Run | null = null
let starting = false
let lastSource: string | null = null // source choisie dans le widget, reprise par le raccourci
let error = ''
let shortcut: string | null = null // raccourci enregistré
let lastWanted: string | null = null // celui du widget, même indisponible
let wired = false

export const recordFolder = (): string => join(app.getPath('videos'), 'Photon')

// Indicateur d'enregistrement : tout passe par ici (une mini-barre pourra s'y brancher).
export function announce(event: 'start' | 'stop' | 'error', detail: string): void {
  if (event === 'start') {
    notify(
      'record',
      {
        title: 'Enregistrement en cours',
        body: shortcut ? `${detail} · ${shortcut} pour arrêter` : detail,
        sticky: true,
        silent: true,
        actions: [{ label: 'Arrêter', run: () => void recordStop() }]
      },
      () => {} // clic sur la carte : elle se ferme, l'enregistrement continue
    )
  } else if (event === 'stop') {
    notify('record', {
      title: 'Enregistrement terminé',
      body: detail,
      actions: [{ label: 'Ouvrir le dossier', run: () => recordOpen(null) }]
    })
  } else notify('record', { title: "L'enregistrement s'est arrêté", body: detail })
}

async function recent(): Promise<Recording[]> {
  const folder = recordFolder()
  try {
    const names = (await readdir(folder)).filter((n) => extname(n).toLowerCase() === '.webm')
    const files = await Promise.all(
      names.map(async (name) => {
        const path = join(folder, name)
        const s = await stat(path).catch(() => null)
        return s ? { path, name, size: s.size, at: s.mtimeMs } : null
      })
    )
    return files
      .filter((f): f is Recording => f !== null && f.path !== run?.path)
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_RECENT)
  } catch {
    return [] // dossier pas encore créé
  }
}
let lastRecent: Recording[] = []

export async function recordState(): Promise<RecordState> {
  lastRecent = await recent()
  const status = run?.stopping
    ? 'stopping'
    : run?.since
      ? 'recording'
      : run || starting
        ? 'starting'
        : 'idle'
  return {
    status,
    since: run?.since ?? null,
    source: run?.source.name ?? '',
    error,
    shortcut,
    recent: lastRecent
  }
}

const push = (): void => void recordState().then((state) => send('photon:record', state))

// Fenêtres de Photon : jamais proposées (Photon se cache pendant l'enregistrement).
const ownIds = (): Set<string> =>
  new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()))

async function sources(thumbs: boolean): Promise<Electron.DesktopCapturerSource[]> {
  const own = ownIds()
  const list = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: thumbs ? THUMB : { width: 0, height: 0 }
  })
  return list.filter((s) => !own.has(s.id))
}

const screenName = (index: number, count: number): string =>
  count > 1 ? `Écran ${index + 1}` : 'Écran entier'

export async function recordSources(): Promise<RecordSource[]> {
  const list = await sources(true).catch(() => [])
  const screens = list.filter((s) => s.id.startsWith('screen:'))
  return list.map((s) => ({
    id: s.id,
    name: s.id.startsWith('screen:') ? screenName(screens.indexOf(s), screens.length) : s.name,
    screen: s.id.startsWith('screen:'),
    thumb: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL()
  }))
}

// Source demandée si elle existe encore, sinon l'écran sous la souris.
async function resolveSource(wanted: string | null): Promise<{ id: string; name: string } | null> {
  const list = await sources(false)
  const screens = list.filter((s) => s.id.startsWith('screen:'))
  const named = (s: Electron.DesktopCapturerSource): { id: string; name: string } => ({
    id: s.id,
    name: s.id.startsWith('screen:') ? screenName(screens.indexOf(s), screens.length) : s.name
  })
  const chosen = wanted ? list.find((s) => s.id === wanted) : undefined
  if (chosen) return named(chosen)
  const under = String(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id)
  const fallback = screens.find((s) => s.display_id === under) ?? screens[0]
  return fallback ? named(fallback) : null
}

// Fichier neuf dans Vidéos\Photon : jamais un enregistrement écrasé.
async function createFile(): Promise<{ path: string; handle: FileHandle }> {
  const folder = recordFolder()
  await mkdir(folder, { recursive: true })
  const now = new Date()
  for (let copy = 1; ; copy++) {
    const path = join(folder, recordingName(now, copy))
    try {
      return { path, handle: await open(path, 'wx') }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || copy >= 50) throw e
    }
  }
}

function wire(): void {
  if (wired) return
  wired = true
  const from = (event: IpcMainEvent): Run | null =>
    run && event.sender === run.win.webContents ? run : null
  ipcMain.on('rec:started', (event) => {
    const r = from(event)
    if (!r || r.since) return
    r.since = Date.now()
    announce('start', r.source.name)
    push()
  })
  ipcMain.on('rec:chunk', (event, chunk: unknown) => {
    const r = from(event)
    if (!r || !(chunk instanceof Uint8Array)) return
    r.bytes += chunk.byteLength
    r.file.write(chunk)
  })
  ipcMain.on('rec:done', (event) => from(event)?.end())
  ipcMain.on('rec:fail', (event, message: unknown) => {
    const r = from(event)
    if (!r) return
    error = typeof message === 'string' ? message.slice(0, 200) : 'Erreur inconnue'
    r.end()
    void recordStop()
  })
}

function createRecorderWindow(r: Omit<Run, 'win'>): BrowserWindow {
  const ses = session.fromPartition(PARTITION)
  // Seule la fenêtre qui filme a le droit de filmer, et seulement la source choisie.
  const allowed = (wc: Electron.WebContents | null, permission: string): boolean =>
    (permission === 'media' || permission === 'display-capture') &&
    !!wc &&
    wc === run?.win.webContents
  ses.setPermissionRequestHandler((wc, permission, allow) => allow(allowed(wc, permission)))
  ses.setPermissionCheckHandler((wc, permission) => allowed(wc, permission))
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const page = request.frame && webContents.fromFrame(request.frame)
    if (!run || page !== run.win.webContents) return callback({})
    callback({ video: r.source, ...(r.options.sound ? { audio: 'loopback' as const } : {}) })
  })
  const win = new BrowserWindow({
    show: false,
    width: 320,
    height: 200,
    skipTaskbar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/recorder.js'),
      partition: PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false, // cachée en permanence : elle ne doit pas être ralentie
      autoplayPolicy: 'no-user-gesture-required', // mixage WebAudio sans clic
      spellcheck: false
    }
  })
  win.webContents.setAudioMuted(true)
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('render-process-gone', () => {
    error = 'Enregistrement interrompu (fenêtre de capture arrêtée)'
    run?.end()
    void recordStop()
  })
  win.webContents.once('did-finish-load', () => win.webContents.send('rec:start', r.options))
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void win.loadURL(`${devUrl}/recorder.html`)
  else void win.loadFile(join(__dirname, '../renderer/recorder.html'))
  return win
}

const options = (raw: unknown): RecordOptions | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const { sound, mic } = raw as Record<string, unknown>
  return typeof sound === 'boolean' && typeof mic === 'boolean' ? { sound, mic } : null
}

export async function recordStart(rawSource: unknown, rawOptions: unknown): Promise<RecordState> {
  const opts = options(rawOptions)
  const wanted = typeof rawSource === 'string' && rawSource.length < 200 ? rawSource : null
  if (run || starting || !opts) return recordState()
  starting = true
  error = ''
  push()
  try {
    wire()
    lastSource = wanted
    hideWindow('enregistrement') // avant de filmer : Photon n'apparaît pas dans la vidéo
    excludeToastsFromCapture(true) // la carte « Enregistrement en cours » non plus
    const source = await resolveSource(wanted)
    if (!source) throw new Error('Aucun écran à filmer')
    const { path, handle } = await createFile()
    const file = handle.createWriteStream()
    file.on('error', (e) => (error = `Écriture impossible : ${e.message}`))
    let end = (): void => {}
    const ended = new Promise<void>((resolve) => (end = resolve))
    const base = {
      file,
      path,
      source,
      options: opts,
      since: null,
      bytes: 0,
      ended,
      end,
      stopping: null
    }
    run = { ...base, win: createRecorderWindow(base) }
    const current = run
    setTimeout(() => {
      if (run === current && !current.since && !current.stopping) {
        error = 'La capture ne démarre pas'
        void recordStop()
      }
    }, START_MS)
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
    excludeToastsFromCapture(false)
    announce('error', error)
  } finally {
    starting = false
  }
  push()
  return recordState()
}

// Arrêt demandé, fin de la source, échec ou Photon qui quitte : tout finit ici, une fois.
// Durée écrite dans l'en-tête : recopie du fichier (≈ 1 s par Go) puis remplacement. Échec :
// l'original reste, lisible sans durée.
async function addDuration(path: string, ms: number): Promise<void> {
  const temp = `${path}.part`
  try {
    const file = await open(path, 'r')
    const head = new Uint8Array(4096)
    const { bytesRead } = await file.read(head, 0, head.length, 0).finally(() => file.close())
    const fixed = withDuration(head.subarray(0, bytesRead), ms)
    if (!fixed) return
    await writeFile(temp, fixed.head)
    await pipeline(
      createReadStream(path, { start: fixed.resumeAt }),
      createWriteStream(temp, { flags: 'a' })
    )
    await rename(temp, path)
  } catch (e) {
    console.warn('[photon] durée non écrite', e)
    await rm(temp, { force: true })
  }
}

export const recordStop = (): Promise<RecordState> => finish(false)

// Photon qui quitte (3 s au plus) : fichier fermé proprement, sans recopie pour la durée.
export const stopRecording = (): Promise<unknown> => finish(true)

function finish(quitting: boolean): Promise<RecordState> {
  const r = run
  if (!r) return recordState()
  r.stopping ??= (async () => {
    const duration = r.since ? Date.now() - r.since : 0
    push()
    if (!r.win.isDestroyed()) r.win.webContents.send('rec:stop')
    await Promise.race([r.ended, new Promise((resolve) => setTimeout(resolve, STOP_MS))])
    r.file.end()
    if (!r.file.closed) await once(r.file, 'close').catch(() => {})
    if (!r.win.isDestroyed()) r.win.destroy()
    run = null
    excludeToastsFromCapture(false)
    const name = r.path.split(/[\\/]/).pop() ?? ''
    if (r.bytes === 0) {
      await rm(r.path, { force: true }) // rien de filmé : pas de fichier vide
      announce('error', error || "Rien n'a été filmé")
    } else {
      if (!quitting && duration > 0) await addDuration(r.path, duration)
      if (error) announce('error', `${error}. Le début est gardé : ${name}`)
      else announce('stop', name)
    }
    push()
  })()
  return r.stopping.then(recordState)
}

export function recordOpen(path: unknown): void {
  if (path === null) {
    const folder = recordFolder()
    hideWindow('dossier des enregistrements')
    void mkdir(folder, { recursive: true }).then(() => shell.openPath(folder))
  } else if (lastRecent.some((r) => r.path === path)) {
    hideWindow('enregistrement ouvert')
    void shell.openPath(path as string)
  }
}

const toggle = (): void => {
  if (run) void recordStop()
  else void recordStart(lastSource, widgetOptions())
}

// Réglages du premier widget Enregistrer du profil (raccourci, son, micro).
function widgetSettings(): Record<string, unknown> | null {
  return data.profile.widgets.find((w) => w.type === 'record')?.settings ?? null
}

function widgetOptions(): RecordOptions {
  const s = widgetSettings()
  return { sound: s?.['sound'] !== false, mic: s?.['mic'] === true }
}

// Profil enregistré ou changé : le raccourci suit le widget (aucun widget : aucun raccourci).
export function syncRecorder(): void {
  const wanted = widgetSettings()?.['shortcut']
  const valid = RECORD_SHORTCUTS.find((s) => s === wanted) ?? null
  if (valid === lastWanted) return
  lastWanted = valid
  if (valid) shortcut = registerShortcut('record', valid, [], toggle)
  else {
    unregisterShortcut('record')
    shortcut = null
  }
  push()
}
