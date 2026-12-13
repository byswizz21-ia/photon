// Outils de Photon donnés à Claude Code quand le compagnon répond (SPEC › Actions) : servis par
// le serveur MCP local (mcp.ts). Chaque outil valide ses paramètres et ne lève jamais d'erreur :
// un échec revient en texte avec error: true, que Claude lit pour se corriger.
import { screen } from 'electron'
import { extname } from 'node:path'
import {
  MUSIC_SERVICES,
  type CompanionEmotion,
  type CompanionGesture,
  type MusicCommand,
  type PomodoroCommand,
  type PomodoroState
} from '../../shared/api'
import type { Bounds, ProfileInfo } from '../../shared/model'
import { data } from '../data'
import { currentMusic, musicControl } from '../music'
import { pomodoroControl } from '../pomodoro'
import { processNames } from '../processes'
import { audioCommands, COMMANDS, type Command } from '../search/commands'
import { normalize } from '../search/rank'
import { findTarget, type OpenTarget } from '../search/search'
import { send } from '../window'
import { listWindows, type WinInfo, type WindowList } from '../windows'
import { sendBodyLayer } from './window'

export interface ToolResult {
  text: string // réponse lue par Claude (français, courte ; JSON pour une liste)
  error?: boolean
}

export interface ToolContext {
  // Carte de validation dans la bulle ; true : accepté. Bypass : true sans rien montrer.
  // Réponse interrompue ou finie avant l'accord : false.
  approve(action: { title: string; detail: string }): Promise<boolean>
}

export interface CompanionTool {
  name: string // nom MCP, vu par Claude comme mcp__photon__<name>
  description: string // en français : quand l'utiliser
  inputSchema: Record<string, unknown> // JSON Schema (type: 'object')
  agentOnly: boolean // true : masqué en mode Question (--disallowedTools)
  run(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult>
}

const MAX_WINDOWS = 30
const MAX_COORD = 100_000 // écran virtuel, en DIP
const MAX_TEXT = 200
const POINT_SIZE = 80 // montrer un point : zone carrée autour
const LIST_WAIT_MS = 2000 // Claude peut attendre l'outil natif plus que le monde du compagnon
const MINUTE = 60_000

export const REFUSED = "L'utilisateur a refusé."
export const NOT_SHOWN = 'Je ne suis pas affiché en ce moment.'

// Paramètre invalide : le message part tel quel à Claude.
class ArgError extends Error {}

const fail = (text: string): ToolResult => ({ text, error: true })
const done = (text: string): ToolResult => ({ text })

// --- Validation des paramètres (pure) ---

export function checkKeys(args: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    const list = allowed.length > 0 ? allowed.join(', ') : 'aucun'
    throw new ArgError(`Paramètre inconnu : ${unknown.join(', ')}. Paramètres possibles : ${list}.`)
  }
}

export function readText(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key]
  if (v === undefined) return undefined
  if (typeof v !== 'string' || !v.trim()) throw new ArgError(`« ${key} » doit être un texte.`)
  if (v.length > MAX_TEXT) throw new ArgError(`« ${key} » : ${MAX_TEXT} caractères au plus.`)
  return v.trim()
}

export function readNumber(
  args: Record<string, unknown>,
  key: string,
  min: number,
  max: number
): number | undefined {
  const v = args[key]
  if (v === undefined) return undefined
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new ArgError(`« ${key} » doit être un nombre entre ${min} et ${max}.`)
  return v
}

// Valeur d'une liste fermée, sans tenir compte des accents ni des majuscules.
export function readChoice<T extends string>(
  args: Record<string, unknown>,
  key: string,
  choices: readonly T[]
): T {
  const v = args[key]
  const found = typeof v === 'string' ? choices.find((c) => c === normalize(v.trim())) : undefined
  if (!found) throw new ArgError(`« ${key} » doit valoir : ${choices.join(', ')}.`)
  return found
}

const readHandle = (args: Record<string, unknown>): string | undefined => {
  const v = args['fenetre']
  if (v === undefined) return undefined
  const id = typeof v === 'number' && Number.isInteger(v) ? String(v) : v
  if (typeof id !== 'string' || !/^\d{1,20}$/.test(id))
    throw new ArgError('« fenetre » doit être un id rendu par fenetres.')
  return id
}

// Une fenêtre ou des coordonnées, pas les deux.
export type Place = { window: string } | { x: number; y: number }
export type Area = { window: string } | { rect: Bounds }

export function readPlace(args: Record<string, unknown>): Place {
  checkKeys(args, ['fenetre', 'x', 'y'])
  const window = readHandle(args)
  const x = readNumber(args, 'x', -MAX_COORD, MAX_COORD)
  const y = readNumber(args, 'y', -MAX_COORD, MAX_COORD)
  if (window !== undefined) {
    if (x !== undefined || y !== undefined) throw new ArgError('Donne « fenetre » ou x et y.')
    return { window }
  }
  if (x === undefined || y === undefined) throw new ArgError('Donne « fenetre » ou x et y.')
  return { x, y }
}

// Sans largeur ni hauteur : une petite zone carrée autour du point.
export function readArea(args: Record<string, unknown>): Area {
  checkKeys(args, ['fenetre', 'x', 'y', 'largeur', 'hauteur'])
  const window = readHandle(args)
  const x = readNumber(args, 'x', -MAX_COORD, MAX_COORD)
  const y = readNumber(args, 'y', -MAX_COORD, MAX_COORD)
  const width = readNumber(args, 'largeur', 1, MAX_COORD)
  const height = readNumber(args, 'hauteur', 1, MAX_COORD)
  const anyCoord = [x, y, width, height].some((v) => v !== undefined)
  if (window !== undefined) {
    if (anyCoord) throw new ArgError('Donne « fenetre » ou x, y, largeur et hauteur.')
    return { window }
  }
  if (x === undefined || y === undefined)
    throw new ArgError('Donne « fenetre » ou x, y, largeur et hauteur.')
  if ((width === undefined) !== (height === undefined))
    throw new ArgError('Donne largeur et hauteur ensemble.')
  if (width === undefined || height === undefined) {
    const half = POINT_SIZE / 2
    return { rect: { x: x - half, y: y - half, width: POINT_SIZE, height: POINT_SIZE } }
  }
  return { rect: { x, y, width, height } }
}

// --- Logique pure ---

// Émotions en français pour Claude → celles du Personnage.
export const EMOTION_NAMES = {
  content: 'happy',
  reflechit: 'thinking',
  surpris: 'surprised',
  inquiet: 'worried',
  erreur: 'error',
  neutre: 'neutral'
} as const satisfies Record<string, CompanionEmotion>
type EmotionName = keyof typeof EMOTION_NAMES
const EMOTION_KEYS = Object.keys(EMOTION_NAMES) as EmotionName[]

export const emotionOf = (name: EmotionName): CompanionEmotion => EMOTION_NAMES[name]

export const MUSIC_ACTIONS = {
  basculer: 'toggle',
  suivant: 'next',
  precedent: 'previous'
} as const satisfies Record<string, MusicCommand>
type MusicAction = keyof typeof MUSIC_ACTIONS
const MUSIC_KEYS = Object.keys(MUSIC_ACTIONS) as MusicAction[]

export const POMODORO_ACTIONS = {
  demarrer: 'start',
  pause: 'pause',
  arreter: 'reset'
} as const satisfies Record<string, PomodoroCommand>
type PomodoroAction = keyof typeof POMODORO_ACTIONS
const POMODORO_KEYS = Object.keys(POMODORO_ACTIONS) as PomodoroAction[]

// Ouverts par Windows comme des programmes : le compagnon demande l'accord avant. Raccourcis et
// liens internet compris (ils peuvent viser un programme) ; ceux du menu Démarrer passent par
// les apps, sans accord.
export const EXECUTABLE_EXTENSIONS = new Set(
  (
    'exe com scr pif bat cmd ps1 psm1 psd1 vbs vbe js jse wsf wsh hta msi msp mst msc cpl jar ' +
    'reg lnk url appref-ms application py pyw ahk inf scf sys dll'
  ).split(' ')
)

export const isExecutable = (path: string): boolean =>
  EXECUTABLE_EXTENSIONS.has(extname(path).slice(1).toLowerCase())

// Accord demandé : fichier qui se lance comme un programme. Apps du menu Démarrer, dossiers,
// fichiers ordinaires et sites : non.
export const needsApproval = (target: Pick<OpenTarget, 'kind' | 'path'>): boolean =>
  target.kind === 'file' && target.path !== null && isExecutable(target.path)

const KIND_LABEL: Record<OpenTarget['kind'], string> = {
  app: "l'app",
  file: 'le fichier',
  folder: 'le dossier',
  site: 'le site'
}

// Fenêtre de fenetres : rectangle arrondi, noms en français pour Claude.
export interface WindowEntry {
  id: string
  titre: string
  app: string
  x: number
  y: number
  largeur: number
  hauteur: number
  active: boolean
  reduite: boolean
}

const round = (r: Bounds): Bounds => ({
  x: Math.round(r.x),
  y: Math.round(r.y),
  width: Math.round(r.width),
  height: Math.round(r.height)
})

// Fenêtres sans titre écartées (Claude ne saurait pas les nommer) ; de la plus haute à la plus
// basse, 30 au plus. Photon et le compagnon sont déjà écartés par l'outil natif (pid).
export function formatWindows(
  list: WindowList,
  screens: Bounds[],
  names: Map<number, string> | null
): string {
  const windows: WindowEntry[] = list.windows
    .filter((w) => w.title.trim())
    .slice(0, MAX_WINDOWS)
    .map((w) => {
      const r = round(w.rect)
      return {
        id: w.handle,
        titre: w.title.trim(),
        app: names?.get(w.pid) ?? w.className,
        x: r.x,
        y: r.y,
        largeur: r.width,
        hauteur: r.height,
        active: w.handle === list.foreground,
        reduite: w.minimized
      }
    })
  const ecrans = screens
    .map(round)
    .map((s) => ({ x: s.x, y: s.y, largeur: s.width, hauteur: s.height }))
  return JSON.stringify({ ecrans, fenetres: windows })
}

// aller_vers une fenêtre : milieu de son bord haut, là où il peut se poser.
export const topCenter = (r: Bounds): { x: number; y: number } => ({
  x: Math.round(r.x + r.width / 2),
  y: Math.round(r.y)
})

// Commandes lançables par Claude : celles de Windows (pas l'interface), présentes maintenant.
export const usableCommands = (commands: readonly Command[]): Command[] =>
  commands.filter((c) => !c.ui && (!c.available || c.available()))

// Profil par son nom : exact (sans accents ni majuscules), sinon un seul qui commence pareil.
export function findProfile(profiles: readonly ProfileInfo[], name: string): ProfileInfo | null {
  const wanted = normalize(name.trim())
  const exact = profiles.find((p) => normalize(p.name) === wanted)
  if (exact) return exact
  const starts = profiles.filter((p) => normalize(p.name).startsWith(wanted))
  return starts.length === 1 ? (starts[0] ?? null) : null
}

export function describeProfiles(profiles: readonly ProfileInfo[], active: string): string {
  if (profiles.length === 0) return 'Aucun profil.'
  const names = profiles.map((p) => (p.id === active ? `${p.name} (actif)` : p.name))
  return `Profils : ${names.join(', ')}.`
}

export function describePomodoro(state: PomodoroState, now: number): string {
  if (state.phase === 'idle') return 'Pomodoro arrêté.'
  const left = Math.max(0, state.running ? state.endsAt - now : state.left)
  const minutes = Math.max(1, Math.ceil(left / MINUTE))
  const phase = state.phase === 'focus' ? 'concentration' : 'pause'
  return state.running
    ? `Pomodoro en cours (${phase}) : encore ${minutes} min.`
    : `Pomodoro en pause (${phase}) : ${minutes} min restantes.`
}

// --- Branchements ---

const screensNow = (): Bounds[] => screen.getAllDisplays().map((d) => d.bounds)

const windowsNow = (): Promise<WindowList | null> => listWindows(LIST_WAIT_MS)

async function windowRect(handle: string): Promise<Bounds> {
  const list = await windowsNow()
  if (!list) throw new ArgError("Je n'arrive pas à lire les fenêtres en ce moment.")
  const found: WinInfo | undefined = list.windows.find((w) => w.handle === handle)
  if (!found) throw new ArgError('Fenêtre introuvable : rappelle fenetres pour avoir les ids.')
  if (found.minimized) throw new ArgError('Cette fenêtre est réduite : rien à montrer.')
  return found.rect
}

const gesture = (g: CompanionGesture, text: string): ToolResult =>
  sendBodyLayer('companion:gesture', g) ? done(text) : fail(NOT_SHOWN)

const allCommands = (): Command[] => usableCommands([...COMMANDS, ...audioCommands()])

const commandList = (): string =>
  allCommands()
    .map((c) => `${c.id} (${c.title}${c.confirm ? ', demande mon accord' : ''})`)
    .join(' ; ')

// Une erreur de paramètre revient à Claude ; toute autre exception aussi, sans planter Photon.
function guarded(
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<ToolResult>
): CompanionTool['run'] {
  return async (args, context) => {
    try {
      return await run(args, context)
    } catch (error) {
      if (error instanceof ArgError) return fail(error.message)
      console.warn('[photon] outil du compagnon en échec :', error)
      return fail("L'outil a échoué de façon inattendue.")
    }
  }
}

const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false
})

const WINDOW_ID = { type: 'string', description: 'id d’une fenêtre rendu par fenetres' }
const coord = (description: string) => ({ type: 'number', description })

const fenetres: CompanionTool = {
  name: 'fenetres',
  description:
    'Liste les écrans et les fenêtres ouvertes (de la plus haute à la plus basse, 30 au plus) : ' +
    'id, titre, app, position et taille en pixels de l’écran virtuel, active, reduite. ' +
    'À appeler avant aller_vers ou montrer une fenêtre.',
  inputSchema: schema({}),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, [])
    const [list, names] = await Promise.all([windowsNow(), processNames().catch(() => null)])
    if (!list) return fail("Je n'arrive pas à lire les fenêtres en ce moment.")
    return done(formatWindows(list, screensNow(), names))
  })
}

const allerVers: CompanionTool = {
  name: 'aller_vers',
  description:
    'Le compagnon vole jusqu’à une fenêtre (il se pose sur son bord haut) ou jusqu’à un point de ' +
    'l’écran. Donne « fenetre » (id de fenetres) ou x et y.',
  inputSchema: schema({
    fenetre: WINDOW_ID,
    x: coord('abscisse du point'),
    y: coord('ordonnée du point')
  }),
  agentOnly: false,
  run: guarded(async (args) => {
    const place = readPlace(args)
    const point = 'window' in place ? topCenter(await windowRect(place.window)) : place
    return gesture({ kind: 'goto', x: point.x, y: point.y }, "J'y vais.")
  })
}

const montrer: CompanionTool = {
  name: 'montrer',
  description:
    'Le compagnon désigne une fenêtre ou une zone de l’écran : il la regarde et l’entoure d’un ' +
    'halo quelques secondes. Donne « fenetre » (id de fenetres) ou x, y, largeur et hauteur ' +
    '(sans largeur ni hauteur : un point).',
  inputSchema: schema({
    fenetre: WINDOW_ID,
    x: coord('bord gauche de la zone (ou le point)'),
    y: coord('bord haut de la zone (ou le point)'),
    largeur: { type: 'number', minimum: 1 },
    hauteur: { type: 'number', minimum: 1 }
  }),
  agentOnly: false,
  run: guarded(async (args) => {
    const area = readArea(args)
    const rect = 'window' in area ? await windowRect(area.window) : area.rect
    return gesture({ kind: 'point', rect: round(rect) }, 'Je montre.')
  })
}

const emotion: CompanionTool = {
  name: 'emotion',
  description: `Donne une émotion au compagnon le temps d’un moment. nom : ${EMOTION_KEYS.join(', ')}.`,
  inputSchema: schema({ nom: { type: 'string', enum: EMOTION_KEYS } }, ['nom']),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['nom'])
    const name = readChoice(args, 'nom', EMOTION_KEYS)
    return gesture({ kind: 'emotion', emotion: emotionOf(name) }, `Émotion : ${name}.`)
  })
}

// Description et schéma lus à chaque tools/list : sorties audio et musique changent.
const commande: CompanionTool = {
  name: 'commande',
  get description() {
    return (
      'Lance une commande de Photon ou de Windows par son id. Les commandes marquées ' +
      `« demande mon accord » affichent une carte de validation. Ids : ${commandList()}.`
    )
  },
  get inputSchema() {
    return schema({ id: { type: 'string', enum: allCommands().map((c) => c.id) } }, ['id'])
  },
  agentOnly: true,
  run: guarded(async (args, context) => {
    checkKeys(args, ['id'])
    const id = readText(args, 'id')
    const command = allCommands().find((c) => c.id === id)
    if (!command) return fail(`Commande inconnue ou indisponible. Ids : ${commandList()}.`)
    if (command.confirm) {
      const allowed = await context.approve({ title: command.title, detail: 'Commande de Photon' })
      if (!allowed) return done(REFUSED)
    }
    command.run()
    return done(`C'est lancé : ${command.title}.`)
  })
}

const ouvrir: CompanionTool = {
  name: 'ouvrir',
  description:
    'Ouvre une app du menu Démarrer, un fichier ou dossier (nom ou chemin complet) ou un site ' +
    '(adresse, ex. youtube.com), trouvé comme dans la barre de Photon. Un fichier qui se lance ' +
    'comme un programme (.exe, .bat, raccourci…) demande l’accord de l’utilisateur.',
  inputSchema: schema(
    { cible: { type: 'string', description: 'nom d’app, de fichier, chemin ou adresse' } },
    ['cible']
  ),
  agentOnly: true,
  run: guarded(async (args, context) => {
    checkKeys(args, ['cible'])
    const text = readText(args, 'cible')
    if (text === undefined) return fail('« cible » est obligatoire.')
    const target = findTarget(text)
    if (!target)
      return fail(
        `Rien trouvé pour « ${text} ». Donne le nom exact d'une app ou d'un fichier, ` +
          "un chemin complet ou l'adresse d'un site."
      )
    if (needsApproval(target)) {
      const allowed = await context.approve({
        title: `Lancer ${target.title}`,
        detail: target.path ?? target.title
      })
      if (!allowed) return done(REFUSED)
    }
    if (!(await target.open())) return fail(`Windows n'a pas pu ouvrir ${target.title}.`)
    return done(`J'ai ouvert ${KIND_LABEL[target.kind]} ${target.title}.`)
  })
}

const musique: CompanionTool = {
  name: 'musique',
  description: `Contrôle la musique ouverte dans Photon. action : ${MUSIC_KEYS.join(', ')} (basculer = lecture/pause).`,
  inputSchema: schema({ action: { type: 'string', enum: MUSIC_KEYS } }, ['action']),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['action'])
    const action = readChoice(args, 'action', MUSIC_KEYS)
    const service = await currentMusic()
    if (!service) return fail('Aucune musique ouverte.')
    await musicControl(service, MUSIC_ACTIONS[action])
    return done(`C'est fait (${MUSIC_SERVICES[service]}).`)
  })
}

const pomodoroTool: CompanionTool = {
  name: 'pomodoro',
  description:
    `Pilote le pomodoro de Photon. action : ${POMODORO_KEYS.join(', ')} ; minutes (1 à 180) : ` +
    'durée de concentration, seulement avec demarrer.',
  inputSchema: schema(
    {
      action: { type: 'string', enum: POMODORO_KEYS },
      minutes: { type: 'integer', minimum: 1, maximum: 180 }
    },
    ['action']
  ),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['action', 'minutes'])
    const action = readChoice(args, 'action', POMODORO_KEYS)
    const minutes = readNumber(args, 'minutes', 1, 180)
    if (minutes !== undefined && action !== 'demarrer')
      return fail('« minutes » va seulement avec demarrer.')
    if (minutes !== undefined && !Number.isInteger(minutes))
      return fail('« minutes » doit être un nombre entier.')
    const state = pomodoroControl(POMODORO_ACTIONS[action], minutes)
    return done(describePomodoro(state, Date.now()))
  })
}

const profil: CompanionTool = {
  name: 'profil',
  description:
    'Sans « nom » : liste les profils de Photon (l’actif est marqué). Avec « nom » : bascule ' +
    'sur ce profil.',
  inputSchema: schema({ nom: { type: 'string', description: 'nom du profil' } }),
  agentOnly: false,
  run: guarded(async (args) => {
    checkKeys(args, ['nom'])
    const name = readText(args, 'nom')
    const active = data.settings.activeProfile
    const list = describeProfiles(data.profiles, active)
    if (name === undefined) return done(list)
    const target = findProfile(data.profiles, name)
    if (!target) return fail(`Profil introuvable. ${list}`)
    if (target.id === active) return done(`Le profil ${target.name} est déjà actif.`)
    send('photon:switchTo', target.id) // comme une pastille, par l'interface (auto.ts)
    return done(`Je passe au profil ${target.name}.`)
  })
}

export const COMPANION_TOOLS: readonly CompanionTool[] = [
  fenetres,
  allerVers,
  montrer,
  emotion,
  commande,
  ouvrir,
  musique,
  pomodoroTool,
  profil
]

export const toolByName = (name: string): CompanionTool | undefined =>
  COMPANION_TOOLS.find((tool) => tool.name === name)
