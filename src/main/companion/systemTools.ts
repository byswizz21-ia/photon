// Outils système du compagnon (V4) : capture d'écran, presse-papier, processus, températures, ports.
// N'importe que toolKit.ts côté compagnon (pas tools.ts : import circulaire).
import { clipboard, desktopCapturer, screen, type Display } from 'electron'
import { basename } from 'node:path'
import type { Bounds } from '../../shared/model'
import type { CpuRam, Disk, PortInfo, ProcessGroup, Temperatures } from '../../shared/api'
import { isPrivate } from '../clipboard'
import { ports } from '../ports'
import { closable, closePids, processes, processNames } from '../processes'
import { cpuRam, disks } from '../system'
import { temperatures } from '../temperatures'
import { listWindows, type WindowList, type WinInfo } from '../windows'
import { windowBeforeBubble, withoutLayers } from './window'
import {
  ArgError,
  checkKeys,
  done,
  fail,
  guarded,
  readChoice,
  readNumber,
  readText,
  REFUSED,
  schema,
  type CompanionTool,
  type ToolImage
} from './toolKit'

// Capture : au plus ce que Claude voit sans la réduire (2576 px de côté, 4784 carrés de 28 px).
// Au-delà, il répondrait en pixels d'une image plus petite et les repères tomberaient à côté.
const MAX_SIDE = 2560
const MAX_PIXELS = 3_600_000
const JPEG_QUALITY = 88
const LIST_WAIT_MS = 2000
const CLIP_READ = 20_000 // caractères rendus à Claude
const CLIP_WRITE = 50_000
const GB = 2 ** 30
const MB = 2 ** 20

// --- Logique pure ---

const fr = (n: number, digits = 0): string => n.toFixed(digits).replace('.', ',')
const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

// Fenêtre à capturer : celle d'avant la bulle, sinon celle au premier plan, sinon la plus haute
// qui a un titre. La liste de l'outil natif écarte déjà Photon et le compagnon (pid).
export function pickWindow(list: WindowList, before: string | null): WinInfo | null {
  const find = (handle: string | null): WinInfo | undefined =>
    handle ? list.windows.find((w) => w.handle === handle) : undefined
  return (
    find(before) ??
    find(list.foreground) ??
    list.windows.find((w) => !w.minimized && w.title.trim()) ??
    null
  )
}

// Taille réelle en pixels physiques, plus grand côté borné.
export function captureSize(
  width: number,
  height: number,
  scale: number
): { width: number; height: number } {
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const k = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)))
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

export type CaptureTarget = { window: string } | { display: number }

// Source de desktopCapturer : « window:<handle>:0 » pour une fenêtre, display_id pour un écran.
export function pickSource<T extends { id: string; display_id: string }>(
  sources: readonly T[],
  target: CaptureTarget
): T | null {
  const found =
    'window' in target
      ? sources.find((s) => s.id.startsWith(`window:${target.window}:`))
      : sources.find((s) => s.display_id === String(target.display))
  return found ?? null
}

// Texte du presse-papier rendu à Claude, coupé au-delà de `max` caractères (et dit).
export function clipboardReply(text: string, max = CLIP_READ): string {
  if (!text.trim()) return 'Le presse-papier ne contient pas de texte.'
  if (text.length <= max) return text
  return (
    `(Presse-papier coupé : ${thousands(max)} premiers caractères sur ${thousands(text.length)}.)\n` +
    text.slice(0, max)
  )
}

export function describeSystem(load: CpuRam, drives: readonly Disk[]): string {
  const ramShare = load.ramTotal > 0 ? (100 * load.ramUsed) / load.ramTotal : 0
  const parts = [
    `CPU ${fr(load.cpu)} %`,
    `RAM ${fr(load.ramUsed / GB, 1)} Go sur ${fr(load.ramTotal / GB, 1)} Go (${fr(ramShare)} %)`
  ]
  if (drives.length > 0) {
    const list = drives.map(
      (d) => `${d.mount} ${fr(d.free / GB)} Go libres sur ${fr(d.total / GB)} Go`
    )
    parts.push(`Disques : ${list.join(', ')}`)
  }
  return `${parts.join(' · ')}.`
}

// nom : à donner à fermer_processus ; app : nom lisible s'il diffère.
export function formatProcesses(list: readonly ProcessGroup[]): string {
  return JSON.stringify(
    list.map((g) => ({
      nom: g.name,
      ...(g.label !== g.name ? { app: g.label } : {}),
      nb: g.count,
      cpu: Math.round(g.cpu * 10) / 10,
      ram_mo: Math.round(g.memory / MB),
      fermable: g.closable
    }))
  )
}

export function describeTemperatures(t: Temperatures): string {
  const cpu =
    t.cpu !== null
      ? `CPU ${fr(t.cpu)} °C`
      : t.lhm
        ? 'CPU inconnue (LibreHardwareMonitor ne donne aucun capteur du processeur)'
        : 'CPU inconnue : Windows ne la donne pas sans LibreHardwareMonitor ouvert avec son ' +
          'serveur web (port 8085)'
  const load = t.gpuLoad !== null ? ` (charge ${fr(t.gpuLoad)} %)` : ''
  const gpu =
    t.gpu !== null
      ? `GPU ${fr(t.gpu)} °C${load}`
      : 'GPU inconnue (pas de carte NVIDIA ni LibreHardwareMonitor)'
  return `${cpu}. ${gpu}.`
}

// reseau : « local » = seulement cette machine, « ouvert » = visible depuis le réseau.
export function formatPorts(list: readonly PortInfo[], port?: number): string {
  const shown = port === undefined ? list : list.filter((p) => p.port === port)
  if (shown.length === 0)
    return port === undefined ? 'Aucun port en écoute.' : `Rien n'écoute sur le port ${port}.`
  return JSON.stringify(
    shown.map((p) => ({
      port: p.port,
      processus: p.name,
      pid: p.pid,
      reseau: p.local ? 'local' : 'ouvert',
      fermable: p.closable
    }))
  )
}

const bareName = (name: string): string =>
  name
    .trim()
    .replace(/\.exe$/i, '')
    .toLowerCase()

// Processus d'un nom (sans tenir compte des majuscules ni de « .exe ») : nom exact et pids.
export function findProcess(
  names: ReadonlyMap<number, string>,
  wanted: string
): { name: string; pids: number[] } | null {
  const key = bareName(wanted)
  const pids = [...names].filter(([, name]) => name.toLowerCase() === key).map(([pid]) => pid)
  const first = pids[0]
  const name = first === undefined ? undefined : names.get(first)
  return name === undefined ? null : { name, pids }
}

// Ceux qui tiennent un port : un par pid.
export const portHolders = (list: readonly PortInfo[], port: number): PortInfo[] =>
  list.filter((p, i) => p.port === port && list.findIndex((q) => q.pid === p.pid) === i)

const readPort = (args: Record<string, unknown>): number | undefined => {
  const port = readNumber(args, 'port', 1, 65535)
  if (port !== undefined && !Number.isInteger(port))
    throw new ArgError('« port » doit être un nombre entier.')
  return port
}

// Texte brut pour le presse-papier : ni coupé ni nettoyé (retraits, retours à la ligne).
function readClipText(args: Record<string, unknown>): string {
  const v = args['texte']
  if (typeof v !== 'string' || !v.trim()) throw new ArgError('« texte » doit être un texte.')
  if (v.length > CLIP_WRITE) throw new ArgError(`« texte » : ${CLIP_WRITE} caractères au plus.`)
  return v
}

// --- Branchements ---

const CAPTURE_TARGETS = ['fenetre', 'ecran'] as const
const SORTS = ['cpu', 'ram'] as const
const CLIP_ACTIONS = ['lire', 'ecrire'] as const

async function grab(target: CaptureTarget, size: { width: number; height: number }) {
  const types: ('window' | 'screen')[] = 'window' in target ? ['window'] : ['screen']
  const sources = await desktopCapturer.getSources({ types, thumbnailSize: size })
  const image = pickSource(sources, target)?.thumbnail
  return image && !image.isEmpty() ? image : null
}

// Zone de l'écran virtuel (pixels Electron) couverte par une image de width × height pixels.
export interface View {
  rect: Bounds
  width: number
  height: number
}

export interface Shot {
  label: string // « de l'écran »
  active: string // titre de la fenêtre utilisée, '' si inconnue
  image: ToolImage
  view: View
}

let last: View | null = null
// Dernière capture vue par Claude : ses repères sont en pixels de cette image.
export const lastView = (): View | null => last

export async function captureView(cible: (typeof CAPTURE_TARGETS)[number]): Promise<Shot> {
  const list = await listWindows(LIST_WAIT_MS)
  const win = list ? pickWindow(list, windowBeforeBubble()) : null
  let target: CaptureTarget
  let size: { width: number; height: number }
  let label: string
  let rect: Bounds
  if (cible === 'fenetre') {
    if (!list) throw new ArgError("Je n'arrive pas à lire les fenêtres en ce moment.")
    if (!win) throw new ArgError('Aucune fenêtre à capturer.')
    if (win.minimized) throw new ArgError(`La fenêtre « ${win.title} » est réduite : rien à voir.`)
    const display = screen.getDisplayMatching(win.rect)
    target = { window: win.handle }
    size = captureSize(win.rect.width, win.rect.height, display.scaleFactor)
    label = `de la fenêtre « ${win.title.trim() || 'sans titre'} »`
    rect = win.rect
  } else {
    const display: Display =
      win && !win.minimized
        ? screen.getDisplayMatching(win.rect)
        : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    target = { display: display.id }
    size = captureSize(display.size.width, display.size.height, display.scaleFactor)
    label = "de l'écran"
    rect = display.bounds
  }
  const image =
    cible === 'fenetre' ? await grab(target, size) : await withoutLayers(() => grab(target, size))
  if (!image)
    throw new ArgError(
      cible === 'fenetre'
        ? 'Fenêtre introuvable pour la capture (fermée ou cachée).'
        : 'Capture de l’écran impossible.'
    )
  last = { rect, ...image.getSize() }
  return {
    label,
    active: win?.title.trim() ?? '',
    image: { data: image.toJPEG(JPEG_QUALITY).toString('base64'), mimeType: 'image/jpeg' },
    view: last
  }
}

const captureTool: CompanionTool = {
  name: 'capture',
  description:
    'Prend une capture de ce que l’utilisateur voit, quand il en parle (« regarde », « cette ' +
    'erreur », « ça ») : cible fenetre (défaut, la fenêtre qu’il utilisait) ou ecran (tout ' +
    'l’écran de cette fenêtre, menus ouverts compris : à prendre avant etape). Rend l’image.',
  inputSchema: schema({ cible: { type: 'string', enum: [...CAPTURE_TARGETS] } }),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['cible'])
    const cible =
      args['cible'] === undefined ? 'fenetre' : readChoice(args, 'cible', CAPTURE_TARGETS)
    const { label, image, view } = await captureView(cible)
    return { text: `Capture ${label}, ${view.width}×${view.height} px.`, image }
  })
}

const pressePapier: CompanionTool = {
  name: 'presse_papier',
  description:
    'Lit ou écrit le texte du presse-papier. lire : quand l’utilisateur parle de « ça », « ce ' +
    'texte » ou demande de corriger, traduire, résumer sans donner le texte. ecrire (texte, ' +
    '50 000 caractères au plus) : y mettre un résultat, puis le lui dire.',
  inputSchema: schema(
    {
      action: { type: 'string', enum: [...CLIP_ACTIONS] },
      texte: { type: 'string', description: 'texte à copier (avec ecrire)' }
    },
    ['action']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['action', 'texte'])
    const action = readChoice(args, 'action', CLIP_ACTIONS)
    if (action === 'lire') {
      if (args['texte'] !== undefined) return fail('« texte » va seulement avec ecrire.')
      if (await isPrivate())
        return fail(
          'Le presse-papier contient une donnée privée (mot de passe) : je ne la lis pas.'
        )
      return done(clipboardReply(await clipboard.readText()))
    }
    const text = readClipText(args)
    await clipboard.writeText(text)
    return done(`C'est dans le presse-papier (${thousands(text.length)} caractères).`)
  })
}

const systeme: CompanionTool = {
  name: 'systeme',
  description:
    'Charge du PC en une ligne : processeur, mémoire vive, place libre des disques. Pour « mon PC ' +
    'rame », « il me reste de la place ? ».',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    const [load, drives] = await Promise.all([cpuRam(), disks()])
    return done(describeSystem(load, drives))
  })
}

const processus: CompanionTool = {
  name: 'processus',
  description:
    'Les 10 programmes les plus gourmands (processus regroupés par nom) : nom, app, nb, cpu (%), ' +
    'ram_mo, fermable. tri : cpu (défaut) ou ram. Pour « mon PC rame », « qu’est-ce qui ' +
    'consomme ».',
  inputSchema: schema({ tri: { type: 'string', enum: [...SORTS] } }),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['tri'])
    const sort = args['tri'] === undefined ? 'cpu' : readChoice(args, 'tri', SORTS)
    const list = await processes(sort)
    if (!list) return fail("Je n'arrive pas à lire les processus en ce moment.")
    return done(formatProcesses(list))
  })
}

const temperaturesTool: CompanionTool = {
  name: 'temperatures',
  description:
    'Températures du processeur et de la carte graphique (et charge GPU), ou pourquoi elles sont ' +
    'inconnues. Pour « mon PC chauffe », « le ventilo souffle ».',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    return done(describeTemperatures(await temperatures()))
  })
}

const portsTool: CompanionTool = {
  name: 'ports',
  description:
    'Ports TCP en écoute : port, processus, pid, reseau (local ou ouvert au réseau), fermable. ' +
    'port : filtrer sur un seul. Pour « le port 3000 est pris », « qu’est-ce qui tourne en local ».',
  inputSchema: schema({ port: { type: 'integer', minimum: 1, maximum: 65535 } }),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['port'])
    const port = readPort(args)
    const list = await ports()
    if (!list) return fail("Je n'arrive pas à lire les ports en ce moment.")
    return done(formatPorts(list, port))
  })
}

const protectedText = (name: string): string =>
  `« ${name} » est un processus protégé (Windows, antivirus ou Photon) : je ne le ferme pas.`

// Jamais Claude Code (il est en train de répondre) ni Photon lui-même (electron.exe en dev).
const SELF = new Set(['claude', basename(process.execPath, '.exe').toLowerCase()])
export const isSelf = (name: string): boolean => SELF.has(name.toLowerCase().replace(/\.exe$/, ''))

const fermerProcessus: CompanionTool = {
  name: 'fermer_processus',
  description:
    'Ferme tous les processus d’un nom (nom rendu par processus, ex. chrome) : fenêtres fermées ' +
    'comme la croix, sinon arrêt. Demande toujours l’accord de l’utilisateur. Jamais Windows ni ' +
    'Photon.',
  inputSchema: schema({ nom: { type: 'string', description: 'nom rendu par processus' } }, ['nom']),
  agentOnly: true,
  run: guarded(async (args, context) => {
    checkKeys(args, ['nom'])
    const wanted = readText(args, 'nom')
    if (wanted === undefined) return fail('« nom » est obligatoire.')
    const names = await processNames()
    if (!names) return fail("Je n'arrive pas à lire les processus en ce moment.")
    const found = findProcess(names, wanted)
    if (!found) return fail(`Aucun processus « ${wanted} ». Appelle processus pour les noms.`)
    if (!closable(found.name) || isSelf(found.name)) return fail(protectedText(found.name))
    const count = found.pids.length
    const allowed = await context.approve({
      title: `Fermer ${found.name}`,
      detail: `${count} processus ${found.name} : fenêtres fermées, sinon arrêt.`
    })
    if (!allowed) return done(REFUSED)
    // Relu après l'accord : des processus ont pu naître ou finir pendant l'attente.
    const now = await processNames()
    const pids = now ? (findProcess(now, found.name)?.pids ?? []) : found.pids
    if (pids.length === 0) return done(`${found.name} est déjà fermé.`)
    return (await closePids(pids, found.name))
      ? done(`J'ai fermé ${found.name}.`)
      : fail(`Windows a refusé de fermer ${found.name}.`)
  })
}

const fermerPort: CompanionTool = {
  name: 'fermer_port',
  description:
    'Libère un port en fermant le processus qui l’écoute (port rendu par ports). Demande ' +
    'toujours l’accord de l’utilisateur. Jamais un processus de Windows ni Photon.',
  inputSchema: schema({ port: { type: 'integer', minimum: 1, maximum: 65535 } }, ['port']),
  agentOnly: true,
  run: guarded(async (args, context) => {
    checkKeys(args, ['port'])
    const port = readPort(args)
    if (port === undefined) return fail('« port » est obligatoire.')
    const list = await ports()
    if (!list) return fail("Je n'arrive pas à lire les ports en ce moment.")
    const holders = portHolders(list, port)
    if (holders.length === 0) return fail(`Rien n'écoute sur le port ${port}.`)
    const locked = holders.find((p) => !p.closable || p.pid === process.pid)
    if (locked) return fail(protectedText(locked.name))
    const names = [...new Set(holders.map((p) => p.name))].join(', ')
    const pids = holders.map((p) => p.pid).join(', ')
    const allowed = await context.approve({
      title: `Fermer ${names}`,
      detail: `Processus ${names} (pid ${pids}) qui écoute sur le port ${port}.`
    })
    if (!allowed) return done(REFUSED)
    // Relu après l'accord : seuls les mêmes pids, s'ils tiennent encore le port.
    const fresh = await ports()
    const still = fresh
      ? portHolders(fresh, port).filter((p) => p.closable && holders.some((h) => h.pid === p.pid))
      : []
    if (still.length === 0) return done(`Le port ${port} est déjà libre.`)
    const closed = await Promise.all(still.map((p) => closePids([p.pid], p.name)))
    return closed.every(Boolean)
      ? done(`J'ai fermé ${names} : le port ${port} est libre.`)
      : fail(`Windows a refusé de fermer ${names}.`)
  })
}

export const SYSTEM_TOOLS: readonly CompanionTool[] = [
  captureTool,
  pressePapier,
  systeme,
  processus,
  temperaturesTool,
  portsTool,
  fermerProcessus,
  fermerPort
]
