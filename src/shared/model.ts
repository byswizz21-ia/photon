// Modèle de données de Photon : types, valeurs par défaut et validation des JSON lus sur disque.
// Les fonctions parse* reçoivent du JSON brut (non fiable) et renvoient un objet valide :
// champ absent ou invalide → valeur par défaut ; racine invalide → erreur (le store passe au .bak).
import { HUD_KINDS, defaultHud, type HudKind, type HudSettings } from './hud'
import { parseBridge, type BridgeSettings } from './bridge'
import {
  GAMEBAR_CORNERS,
  GAMEBAR_ITEMS,
  defaultGameBar,
  type GameBarItem,
  type GameBarSettings
} from './gamebar'
import { WAVE_STRENGTH } from './wave' // --- wave ---
import { BAR_HEIGHT, parseBarSlot, type BarEdge, type BarSlot } from './bar' // --- bar ---
import { ISLAND_GLASS, type IslandGlass } from './glass' // --- glass ---
import { defaultTaskbar, parseTaskbar, type TaskbarSettings } from './taskbar' // --- taskbar ---

export type WindowMode = 'fullscreen' | 'window'

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface Settings {
  shortcut: string // accélérateur Electron, ex. "Super+Shift+Space"
  barShortcut: string // mini-mode : la barre de commande seule
  mode: WindowMode
  alwaysOnTop: boolean // mode fenêtre uniquement
  pinned: boolean // mode fenêtre : reste ouvert (ni Échap ni une app ouverte ne le cachent), affiché au démarrage
  windowBounds: Bounds | null // dernière position en mode fenêtre
  windowBoundsByScreens: Record<string, Bounds> // la même, par configuration d'écrans
  screen: string // 'mouse' (écran de la souris), 'primary' (principal) ou id d'un écran
  activeProfile: string // nom de fichier dans profiles/, sans .json
  theme: string // thème global, nom de fichier dans themes/
  reduceMotion: boolean
  autoProfiles: boolean // bascule automatique selon les règles des profils
  liveBlur: boolean // mode fenêtre : flou fait par Photon (capture de l'écran), réglable
  sound: SoundSettings
  notifications: NotifySettings
  introSeen: boolean // animation de première ouverture déjà vue (ou passée)
  favorites: string[] // types de widgets en favori (étoile), en tête du menu « Ajouter »
  island: IslandSettings // Îlot : pilule en haut de l'écran (src/main/island.ts)
  // --- Point d'entrée local et micro ---
  bridge: BridgeSettings // serveur HTTP local (src/main/bridge.ts), désactivé par défaut
  micShortcut: string // couper / rétablir le micro, '' = aucun raccourci
  windowsNotifications: WinNotifySettings
  gameBar: GameBarSettings // barre d'infos par-dessus les jeux (src/main/gamebar.ts)
  plugins: boolean // widgets externes (dossier plugins/) autorisés ; désactivé par défaut
  companion: CompanionSettings // compagnon de bureau (design/compagnon/SPEC.md)
}

// --- Îlot ---
// Ce que devient l'îlot sur un écran : affiché, réduit à un point, ou caché.
export type IslandRule = 'show' | 'dot' | 'hide'

export interface IslandSettings {
  enabled: boolean // désactivé par défaut
  shape: 'float' | 'notch' // pilule flottante, ou encoche collée au bord haut
  screen: 'primary' | 'mouse' | 'all' // all : un îlot par écran
  offset: number // px entre le bord haut et la pilule flottante
  show: { clock: boolean; music: boolean; timer: boolean } // contenu au repos
  fullscreen: Exclude<IslandRule, 'show'> // app en plein écran (jeu, visio, vidéo)
  apps: Record<string, IslandRule> // « jeu.exe » → règle, prioritaire sur la précédente
  hud: HudSettings // pop-ups système affichés dans l'îlot (src/main/hud.ts)
  // --- wave ---
  wave: { enabled: boolean; strength: number } // onde musicale sur la pilule (src/main/wave.ts)
  // --- actions ---
  image: string // image ou GIF de la pilule : copie dans images/ (photon://images/<nom>), '' : aucune
  // --- music ---
  cover: boolean // îlot teinté par la pochette du morceau en cours
  lyrics: 'auto' | 'on' | 'off' // paroles en direct ; auto : comme les widgets de musique
  // --- bar ---
  // pilule seule, barre en verre sur tout le bord, ou dock : grande pilule flottante centrée
  // (apps et widgets dedans)
  layout: 'island' | 'bar' | 'dock'
  dockLook: 'obsidian' | 'drop' | 'horizon' // look du dock : Obsidienne, Goutte, Horizon
  dockTint: string // '#rrggbb' : couleur du verre du dock ; '' : celle du look
  dockOpacity: number // 0..1, opacité de cette couleur (ignorée sans dockTint)
  edge: BarEdge // bord de la barre
  height: number // px, hauteur de la barre (BAR_HEIGHT)
  autoHide: boolean // barre ou dock cachés, sortis quand la souris touche le bord ; rien réservé
  // --- glass ---
  glass: IslandGlass // verre : fond d'écran flouté (léger) ou écran filmé (flou réel)
  // --- taskbar ---
  taskbar: TaskbarSettings // remplacer la barre des tâches de Windows (src/main/taskbar.ts)
}

export const defaultIsland = (): IslandSettings => ({
  enabled: false,
  shape: 'float',
  screen: 'primary',
  offset: 8,
  show: { clock: true, music: true, timer: true },
  fullscreen: 'hide',
  apps: {},
  hud: defaultHud(),
  // --- wave ---
  wave: { enabled: true, strength: WAVE_STRENGTH.default },
  // --- actions ---
  image: '',
  // --- music ---
  cover: true,
  lyrics: 'auto',
  // --- bar ---
  layout: 'island',
  dockLook: 'obsidian',
  dockTint: '',
  dockOpacity: 0.35,
  edge: 'bottom',
  height: BAR_HEIGHT.default,
  autoHide: true,
  // --- glass ---
  glass: 'wallpaper',
  // --- taskbar ---
  taskbar: defaultTaskbar()
})

const ISLAND_RULES = ['show', 'dot', 'hide'] as const
const MAX_ISLAND_APPS = 50

function parseIsland(v: unknown): IslandSettings {
  const d = defaultIsland()
  if (!isObject(v)) return d
  const show = isObject(v.show) ? v.show : {}
  const apps = isObject(v.apps)
    ? Object.entries(v.apps)
        .filter(([exe, rule]) => isExeName(exe) && ISLAND_RULES.includes(rule as IslandRule))
        .map(([exe, rule]) => [exe.toLowerCase(), rule as IslandRule] as const)
        .slice(0, MAX_ISLAND_APPS)
    : []
  return {
    enabled: v.enabled === true,
    shape: oneOf(v.shape, ['float', 'notch'], d.shape),
    screen: oneOf(v.screen, ['primary', 'mouse', 'all'], d.screen),
    offset: int(v.offset, 0, 200, d.offset),
    show: {
      clock: show.clock !== false,
      music: show.music !== false,
      timer: show.timer !== false
    },
    fullscreen: oneOf(v.fullscreen, ['hide', 'dot'], d.fullscreen),
    apps: Object.fromEntries(apps),
    hud: parseHud(v.hud),
    // --- wave ---
    wave: parseWave(v.wave),
    // --- actions ---
    image: typeof v.image === 'string' && ISLAND_IMAGE.test(v.image) ? v.image : d.image,
    // --- music ---
    cover: v.cover !== false,
    lyrics: oneOf(v.lyrics, ['auto', 'on', 'off'], d.lyrics),
    // --- bar ---
    layout: oneOf(v.layout, ['island', 'bar', 'dock'], d.layout),
    dockLook: oneOf(v.dockLook, ['obsidian', 'drop', 'horizon'], d.dockLook),
    dockTint: isHex(v.dockTint) ? v.dockTint : d.dockTint,
    dockOpacity:
      typeof v.dockOpacity === 'number' && Number.isFinite(v.dockOpacity)
        ? Math.min(1, Math.max(0, v.dockOpacity))
        : d.dockOpacity,
    edge: oneOf(v.edge, ['top', 'bottom'], d.edge),
    height: int(v.height, BAR_HEIGHT.min, BAR_HEIGHT.max, d.height),
    autoHide: v.autoHide !== false,
    // --- glass ---
    glass: oneOf(v.glass, ISLAND_GLASS, d.glass),
    // --- taskbar ---
    taskbar: parseTaskbar(v.taskbar)
  }
}

// --- wave ---
// Onde musicale : active sauf si coupée (false), force bornée.
function parseWave(v: unknown): IslandSettings['wave'] {
  const wave = isObject(v) ? v : {}
  const { min, max, default: d } = WAVE_STRENGTH
  return { enabled: wave.enabled !== false, strength: num(wave.strength, min, max, d) }
}

// Nom d'une copie faite par importFile (src/main/background.ts) : jamais un chemin.
const ISLAND_IMAGE = /^[\w-]{1,64}\.(jpg|jpeg|png|webp|gif|avif|bmp)$/

// Pop-ups système : chacun actif sauf s'il est explicitement coupé (false).
function parseHud(v: unknown): HudSettings {
  const hud = isObject(v) ? v : {}
  const kinds = Object.keys(HUD_KINDS) as HudKind[]
  return Object.fromEntries(kinds.map((k) => [k, hud[k] !== false])) as HudSettings
}

// --- Notifications Windows ---
// Notifications des autres apps lues dans la base de Windows (src/main/winnotify.ts), en mémoire
// seulement. Coupé par défaut : rien n'est lu tant que l'utilisateur ne l'a pas activé.
export interface WinNotifySettings {
  enabled: boolean
  relay: string[] // AUMID des apps dont chaque nouvelle notification devient une carte de Photon
}

// Tailles du compagnon : [nom, diamètre en pixels à 100 % d'échelle Windows].
export const COMPANION_SIZES = {
  small: ['Petit', 32],
  medium: ['Moyen', 40],
  large: ['Grand', 56]
} as const
export type CompanionSize = keyof typeof COMPANION_SIZES

// Raccourci pour lui parler : liste fermée ; '' = aucun.
export const COMPANION_SHORTCUTS = ['Super+Alt+C', 'Ctrl+Alt+C', ''] as const
export type CompanionShortcut = (typeof COMPANION_SHORTCUTS)[number]

export interface CompanionSettings {
  enabled: boolean
  size: CompanionSize
  shortcut: CompanionShortcut // champ V1, optionnel dans le fichier
  mode: 'question' | 'agent' // mode de la bulle à chaque lancement (jamais Bypass), champ V1
  chatter: CompanionChatter // champ V3, optionnel dans le fichier
  announce: boolean // annonce les notifications de Photon dans sa bulle, champ V3
  brief: boolean // brief du matin, une fois par jour (bavardage normal seulement), champ V4
  groove: boolean // danse sur la musique de Photon (casque, écoute du son du PC), champ V5
  mic: boolean // mode écoute : micro écouté en permanence (musique autour de toi), champ V5
  roam: boolean // se balade quand on ne se sert pas de lui, champ V7
  material: CompanionMaterial // matière du corps, champ V7
  skin: CompanionSkin // forme du corps, champ V8
  talk: CompanionTalk // parle de lui-même (bavardage normal seulement), champ V7
}

// Bavardage : silencieux = il ne parle que si on lui parle (sauf une action qui attend l'accord).
export type CompanionChatter = 'normal' | 'silent'

// Matière du corps (draw.ts). Classique : le dessin d'avant le V7.
export const COMPANION_MATERIALS = ['glass', 'light', 'candy', 'classic'] as const
export type CompanionMaterial = (typeof COMPANION_MATERIALS)[number]

// Forme du corps (skins.ts) et son nom dans les réglages.
export const COMPANION_SKINS = {
  ball: 'Boule',
  cat: 'Chat',
  bunny: 'Lapin',
  ghost: 'Fantôme',
  flame: 'Flamme',
  robot: 'Robot'
} as const
export type CompanionSkin = keyof typeof COMPANION_SKINS

// Parle de lui-même : jamais, au plus toutes les 45 min ou toutes les 15 min.
export const COMPANION_TALK = ['never', 'sometimes', 'often'] as const
export type CompanionTalk = (typeof COMPANION_TALK)[number]

// Notifications de Photon, par source : [nom, quand elle arrive]. L'avertissement du
// minuteur d'arrêt n'est pas listé : il part toujours (sinon le PC s'éteindrait sans prévenir).
export const NOTIFY_SOURCES = {
  calendar: ['Agenda', 'Avant chaque événement (délai réglé dans le widget)'],
  countdown: ['Compte à rebours', 'La veille et le jour J, à partir de 9 h'],
  micro: ['Micro-entreprise', 'Déclaration URSSAF : 7 jours avant, puis le dernier jour'],
  timetrack: ['Suivi du temps', 'Chrono qui tourne depuis plus de 4 h'],
  pomodoro: ['Pomodoro', 'Fin du travail et de la pause'],
  eyes: ['Pause des yeux', 'Regarder au loin, à intervalle réglé dans le widget'],
  claude: ['Claude', "Demande d'accord, Photon caché"],
  music: ['Musique', 'Changement de morceau (option de chaque lecteur)'],
  profiles: ['Profils automatiques', 'Bascule vers un autre profil'],
  birthdays: ['Anniversaires', 'La veille et le jour J, à partir de 9 h'],
  subscriptions: ['Abonnements', 'La veille d’un prélèvement, 7 jours avant un abonnement annuel'],
  // --- Point d'entrée local et micro ---
  bridge: ['Point d’entrée local', 'Messages envoyés par tes scripts (POST /notify)'],
  agents: ['Claude Code', 'Une session attend ta réponse ou a fini (hooks)'],
  call: ['Micro', 'Micro coupé par le raccourci, tant qu’il le reste'],
  // --- Widgets du lot 6 ---
  sites: ['Sites en ligne', 'Site en panne puis revenu (option de chaque site)'],
  windows: ['Notifications Windows', 'Apps relayées depuis le widget Notifications'],
  companion: ['Rappels du compagnon', 'Ceux que tu lui demandes (« rappelle-moi… »)']
} as const
export type NotifySource = keyof typeof NOTIFY_SOURCES

export type NotifyStyle = 'photon' | 'windows' // cartes de Photon, ou notifications de Windows

export interface NotifySettings {
  enabled: boolean
  style: NotifyStyle
  sources: Record<string, boolean> // source absente = activée ; inconnues gardées (retour en arrière)
}

// Sons de l'interface (src/renderer/sound.svelte.ts), par famille.
// Ambiances sonores : [nom, caractère]. Les trois premières sont synthétisées, les autres
// jouent des fichiers (src/renderer/sounds/).
export const SOUND_PRESETS = {
  glass: ['Verre', 'Cloches de verre, claires'],
  wood: ['Bois', 'Marimba feutré, chaleureux'],
  air: ['Souffle', 'De l’air, presque rien'],
  sine: ['Onde', 'Sinusoïdes pures, très courtes'],
  tactile: ['Tactile', 'Clics et touches, comme un vrai bouton']
} as const

export type SoundPreset = keyof typeof SOUND_PRESETS

export interface SoundSettings {
  enabled: boolean
  preset: SoundPreset
  volume: number // 0..1, volume propre à Photon (celui de Windows n'est jamais touché)
  window: boolean // ouverture et fermeture de Photon
  clicks: boolean // boutons, cases, réglages, profils
  grid: boolean // mode édition : ajouter, supprimer, poser un widget
}

export type Background =
  | { type: 'wallpaper' }
  | { type: 'image'; path: string }
  | { type: 'gradient'; from: string; to: string }
  | { type: 'glow' } // scène colorée de Photon (Background.svelte)

export type Density = 'compact' | 'comfortable'

// Police de toute l'interface (thème).
export interface FontSettings {
  family: string // '' = Satoshi (police de Photon) ; « file:<nom> » = police importée ; sinon police Windows
  weight: number // décalage de graisse ajouté à tous les textes, -200 (fin) à +300 (gras)
  scale: number // taille des textes, 0,8 à 1,4
}

export interface Theme {
  background: Background
  accent: 'auto' | string // 'auto' = extraite du fond, sinon '#rrggbb'
  blur: number // px, flou du panneau de verre en plein écran
  opacity: number // 0..1, opacité du verre
  radius: number // px, arrondi des cartes
  density: Density
  font: FontSettings
  tint: string // '#rrggbb', couleur du verre du panneau (fond derrière les widgets)
  panelWidth: number // plein écran : largeur du panneau, 0,5 à 1 (part de l'écran)
  fill: boolean // plein écran : le panneau remplit tout l'écran, sans marge
  musicTint: boolean // le verre prend la teinte de la pochette pendant la lecture
}

export interface WidgetInstance {
  id: string
  type: string // nom du dossier dans src/renderer/widgets/
  x: number
  y: number
  w: number
  h: number
  settings: Record<string, unknown>
  desk?: Bounds // épinglé sur le bureau : position et taille de sa fenêtre (px, écran virtuel)
  bar?: BarSlot // dans la barre (src/shared/bar.ts), pas dans la grille
}

// Bascule automatique vers un profil (réglage autoProfiles) : au lancement d'une de ces apps,
// ou au début de la plage horaire.
export interface AutoRules {
  apps: string[] // exécutables en minuscules, ex. « geometrydash.exe »
  hours: { from: string; to: string; days: number[] } | null // « HH:MM », jours 0 = dimanche
}

export interface Profile {
  version: number // format du fichier (PROFILE_VERSION) : dit quelles conversions lui appliquer
  name: string
  createdAt: number // ms ; ordre des pastilles et de Ctrl+1, Ctrl+2…
  theme: string | null // thème attaché au profil, sinon thème global
  focus: boolean // profil Focus : « Ne pas déranger » + pomodoro à l'activation
  auto: AutoRules
  widgets: WidgetInstance[]
}

// Profil vu dans la liste : id = nom du fichier dans profiles/, sans .json.
export interface ProfileInfo {
  id: string
  name: string
  focus: boolean
  auto: AutoRules
}

export const MAX_PROFILE_NAME = 40

// Win+Shift+Espace est réservé par Windows (changement de langue) : register() échoue, testé.
export const SHORTCUTS = ['Super+Alt+Space', 'Super+Shift+Space', 'Ctrl+Alt+Space'] as const
// Alt+Espace : comme PowerToys Run (remplace le menu système de la fenêtre active).
// Pas Ctrl+Espace : pris par les éditeurs de code et les claviers asiatiques.
export const BAR_SHORTCUTS = ['Alt+Space', 'Super+Ctrl+Space', 'Ctrl+Shift+Space'] as const
export const DEFAULT_ACCENT = '#7CC4FF'
export const DEFAULT_TINT = '#090a0e'

// 'Super+Alt+Space' → 'Win+Alt+Espace'
export const shortcutLabel = (accelerator: string): string =>
  accelerator.replace('Super', 'Win').replace('Shift', 'Maj').replace('Space', 'Espace')

export const defaultSettings = (): Settings => ({
  shortcut: SHORTCUTS[0],
  barShortcut: BAR_SHORTCUTS[0],
  mode: 'fullscreen',
  alwaysOnTop: false,
  pinned: false,
  windowBounds: null,
  windowBoundsByScreens: {},
  screen: 'mouse',
  activeProfile: 'default',
  theme: 'default',
  reduceMotion: false,
  autoProfiles: false,
  liveBlur: false,
  sound: defaultSound(),
  notifications: { enabled: true, style: 'photon', sources: {} },
  introSeen: false,
  favorites: [],
  island: defaultIsland(),
  bridge: parseBridge(null),
  micShortcut: '', // raccourci global : seulement si on le choisit
  windowsNotifications: { enabled: false, relay: [] },
  gameBar: defaultGameBar(),
  plugins: false,
  companion: defaultCompanion()
})

export const defaultCompanion = (): CompanionSettings => ({
  enabled: true,
  size: 'medium',
  shortcut: 'Super+Alt+C',
  mode: 'question',
  chatter: 'normal',
  announce: false,
  brief: true,
  groove: true,
  mic: false,
  roam: true,
  material: 'glass',
  skin: 'ball',
  talk: 'sometimes'
})

export const defaultSound = (): SoundSettings => ({
  enabled: true,
  preset: 'wood',
  volume: 0.5,
  window: true,
  clicks: true,
  grid: true
})

export const defaultTheme = (): Theme => ({
  background: { type: 'wallpaper' },
  accent: 'auto',
  blur: 48,
  opacity: 0.5,
  radius: 24,
  density: 'comfortable',
  font: { family: '', weight: 0, scale: 1 },
  tint: DEFAULT_TINT,
  panelWidth: 0.7,
  fill: false,
  musicTint: false
})

export const defaultProfile = (): Profile => ({
  version: PROFILE_VERSION,
  name: 'Principal',
  createdAt: 0,
  theme: null,
  focus: false,
  auto: { apps: [], hours: null },
  widgets: [
    { id: 'clock', type: 'clock', x: 0, y: 0, w: 6, h: 2, settings: {} },
    { id: 'system', type: 'system', x: 6, y: 0, w: 3, h: 2, settings: {} },
    { id: 'disks', type: 'disks', x: 9, y: 0, w: 3, h: 2, settings: {} },
    { id: 'launcher', type: 'launcher', x: 0, y: 2, w: 12, h: 2, settings: {} }
  ]
})

type Json = Record<string, unknown>

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
export const isName = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)

function num(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}

function int(v: unknown, min: number, max: number, fallback: number): number {
  return Math.round(num(v, min, max, fallback))
}

function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return options.includes(v as T) ? (v as T) : fallback
}

function root(raw: unknown): Json {
  if (!isObject(raw)) throw new Error('JSON invalide : objet attendu')
  return raw
}

function parseBounds(v: unknown): Bounds | null {
  if (!isObject(v)) return null
  const { x, y, width, height } = v
  const ok = [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
  return ok
    ? { x: x as number, y: y as number, width: width as number, height: height as number }
    : null
}

const MAX_SCREEN_SETUPS = 10 // configurations d'écrans mémorisées

function parseBoundsMap(v: unknown): Record<string, Bounds> {
  if (!isObject(v)) return {}
  const entries = Object.entries(v)
    .map(([key, value]) => [key.slice(0, 500), parseBounds(value)] as const)
    .filter((entry): entry is readonly [string, Bounds] => entry[1] !== null)
  return Object.fromEntries(entries.slice(-MAX_SCREEN_SETUPS))
}

function parseSound(v: unknown): SoundSettings {
  const d = defaultSound()
  if (!isObject(v)) return d
  const flag = (value: unknown, fallback: boolean): boolean =>
    typeof value === 'boolean' ? value : fallback
  return {
    enabled: flag(v.enabled, d.enabled),
    preset:
      typeof v.preset === 'string' && Object.hasOwn(SOUND_PRESETS, v.preset)
        ? (v.preset as SoundPreset)
        : d.preset,
    volume: num(v.volume, 0, 1, d.volume),
    window: flag(v.window, d.window),
    clicks: flag(v.clicks, d.clicks),
    grid: flag(v.grid, d.grid)
  }
}

function parseNotify(v: unknown): NotifySettings {
  if (!isObject(v)) return { enabled: true, style: 'photon', sources: {} }
  const sources = isObject(v.sources)
    ? Object.fromEntries(
        Object.entries(v.sources).filter(([key, on]) => isName(key) && typeof on === 'boolean')
      )
    : {}
  return {
    enabled: v.enabled !== false,
    style: v.style === 'windows' ? 'windows' : 'photon',
    sources: sources as Record<string, boolean>
  }
}

// Clés inconnues gardées (réglages d'une version plus récente : retour en arrière).
function parseCompanion(v: unknown): CompanionSettings {
  const d = defaultCompanion()
  if (!isObject(v)) return d
  return {
    ...v,
    enabled: typeof v.enabled === 'boolean' ? v.enabled : d.enabled,
    size:
      typeof v.size === 'string' && Object.hasOwn(COMPANION_SIZES, v.size)
        ? (v.size as CompanionSize)
        : d.size,
    shortcut: COMPANION_SHORTCUTS.includes(v.shortcut as CompanionShortcut)
      ? (v.shortcut as CompanionShortcut)
      : d.shortcut,
    mode: v.mode === 'agent' ? 'agent' : d.mode,
    chatter: v.chatter === 'silent' ? 'silent' : d.chatter,
    announce: typeof v.announce === 'boolean' ? v.announce : d.announce,
    brief: typeof v.brief === 'boolean' ? v.brief : d.brief,
    groove: typeof v.groove === 'boolean' ? v.groove : d.groove,
    mic: typeof v.mic === 'boolean' ? v.mic : d.mic,
    roam: typeof v.roam === 'boolean' ? v.roam : d.roam,
    material: oneOf(v.material, COMPANION_MATERIALS, d.material),
    skin: oneOf(v.skin, Object.keys(COMPANION_SKINS) as CompanionSkin[], d.skin),
    talk: oneOf(v.talk, COMPANION_TALK, d.talk)
  }
}

export function parseSettings(raw: unknown): Settings {
  const v = root(raw)
  const d = defaultSettings()
  return {
    shortcut: typeof v.shortcut === 'string' && v.shortcut ? v.shortcut : d.shortcut,
    barShortcut: typeof v.barShortcut === 'string' && v.barShortcut ? v.barShortcut : d.barShortcut,
    mode: oneOf(v.mode, ['fullscreen', 'window'], d.mode),
    alwaysOnTop: typeof v.alwaysOnTop === 'boolean' ? v.alwaysOnTop : d.alwaysOnTop,
    pinned: typeof v.pinned === 'boolean' ? v.pinned : d.pinned,
    windowBounds: parseBounds(v.windowBounds),
    windowBoundsByScreens: parseBoundsMap(v.windowBoundsByScreens),
    screen:
      typeof v.screen === 'string' && /^(mouse|primary|\d{1,20})$/.test(v.screen)
        ? v.screen
        : d.screen,
    activeProfile: isName(v.activeProfile) ? v.activeProfile : d.activeProfile,
    theme: isName(v.theme) ? v.theme : d.theme,
    reduceMotion: typeof v.reduceMotion === 'boolean' ? v.reduceMotion : d.reduceMotion,
    autoProfiles: v.autoProfiles === true,
    liveBlur: v.liveBlur === true,
    sound: parseSound(v.sound),
    notifications: parseNotify(v.notifications),
    introSeen: v.introSeen === true,
    // Types inconnus gardés (widget d'une version plus récente) ; doublons retirés.
    favorites: Array.isArray(v.favorites)
      ? [...new Set(v.favorites.filter(isName))].slice(0, 200)
      : [],
    island: parseIsland(v.island),
    bridge: parseBridge(v.bridge),
    micShortcut:
      typeof v.micShortcut === 'string' && v.micShortcut.length <= 60
        ? v.micShortcut
        : d.micShortcut,
    windowsNotifications: parseWinNotify(v.windowsNotifications),
    gameBar: parseGameBar(v.gameBar),
    plugins: v.plugins === true,
    companion: parseCompanion(v.companion)
  }
}

// --- Barre de jeu ---
export function parseGameBar(v: unknown): GameBarSettings {
  const d = defaultGameBar()
  if (!isObject(v)) return d
  const apps = Array.isArray(v.apps) ? v.apps.filter(isExeName).map((a) => a.toLowerCase()) : []
  const isItem = (item: unknown): item is GameBarItem =>
    typeof item === 'string' && Object.hasOwn(GAMEBAR_ITEMS, item)
  return {
    enabled: v.enabled === true,
    trigger: oneOf(v.trigger, ['fullscreen', 'apps'], d.trigger),
    apps: [...new Set(apps)].slice(0, MAX_AUTO_APPS),
    corner: oneOf(v.corner, GAMEBAR_CORNERS, d.corner),
    opacity: num(v.opacity, 0.3, 1, d.opacity),
    scale: num(v.scale, 0.8, 1.6, d.scale),
    items: Array.isArray(v.items) ? [...new Set(v.items.filter(isItem))] : d.items,
    background: typeof v.background === 'boolean' ? v.background : d.background,
    shortcut: typeof v.shortcut === 'string' && v.shortcut ? v.shortcut : d.shortcut
  }
}

// AUMID d'une app (« com.squirrel.Discord.Discord », « Microsoft.Pkg_8wekyb3d8bbwe!App »…).
export const isAumid = (v: unknown): v is string =>
  typeof v === 'string' && /^[\w.!{}\\-]{1,300}$/.test(v)

function parseWinNotify(v: unknown): WinNotifySettings {
  if (!isObject(v)) return { enabled: false, relay: [] }
  const relay = Array.isArray(v.relay) ? [...new Set(v.relay.filter(isAumid))].slice(0, 50) : []
  return { enabled: v.enabled === true, relay }
}

function parseBackground(v: unknown): Background {
  if (isObject(v)) {
    if (v.type === 'image' && typeof v.path === 'string' && v.path)
      return { type: 'image', path: v.path }
    if (v.type === 'gradient' && isHex(v.from) && isHex(v.to)) {
      return { type: 'gradient', from: v.from, to: v.to }
    }
    if (v.type === 'glow') return { type: 'glow' }
  }
  return { type: 'wallpaper' }
}

// Nom de police écrit tel quel dans le CSS (entre guillemets) : pas de guillemet ni d'accolade.
const isFontFamily = (v: unknown): v is string =>
  typeof v === 'string' && /^[^"'\\;{}<>]{0,100}$/.test(v)

function parseFont(v: unknown): FontSettings {
  const d = defaultTheme().font
  if (!isObject(v)) return d
  return {
    family: isFontFamily(v.family) ? v.family.trim() : d.family,
    weight: Math.round(num(v.weight, -200, 300, d.weight) / 50) * 50,
    scale: num(v.scale, 0.8, 1.4, d.scale)
  }
}

export function parseTheme(raw: unknown): Theme {
  const v = root(raw)
  const d = defaultTheme()
  return {
    background: parseBackground(v.background),
    accent: v.accent === 'auto' || isHex(v.accent) ? (v.accent as string) : d.accent,
    blur: int(v.blur, 0, 120, d.blur),
    opacity: num(v.opacity, 0, 1, d.opacity),
    radius: int(v.radius, 0, 40, d.radius),
    density: oneOf(v.density, ['compact', 'comfortable'], d.density),
    font: parseFont(v.font),
    tint: isHex(v.tint) ? v.tint : d.tint,
    panelWidth: num(v.panelWidth, 0.5, 1, d.panelWidth),
    fill: v.fill === true,
    musicTint: v.musicTint === true
  }
}

// Fenêtre d'un widget épinglé sur le bureau : taille bornée, position entière. Absente ou
// abîmée : le widget n'est pas épinglé.
export const DESK_SIZE = { minWidth: 120, minHeight: 80, max: 4000 }
export const MAX_DESK = 8 // widgets épinglés à la fois (une fenêtre chacun)

export function parseDesk(v: unknown): Bounds | null {
  const b = parseBounds(v)
  if (!b) return null
  return {
    x: int(b.x, -100_000, 100_000, 0),
    y: int(b.y, -100_000, 100_000, 0),
    width: int(b.width, DESK_SIZE.minWidth, DESK_SIZE.max, DESK_SIZE.minWidth),
    height: int(b.height, DESK_SIZE.minHeight, DESK_SIZE.max, DESK_SIZE.minHeight)
  }
}

function parseWidget(v: unknown): WidgetInstance | null {
  if (!isObject(v) || typeof v.id !== 'string' || !v.id || !isName(v.type)) return null
  const { desk: rawDesk, bar: rawBar, ...rest } = v
  const desk = parseDesk(rawDesk)
  const bar = parseBarSlot(rawBar)
  return {
    ...rest, // champs d'une autre version de Photon : gardés tels quels, ignorés ici
    id: v.id,
    type: v.type,
    x: int(v.x, 0, 1000, 0),
    y: int(v.y, 0, 1000, 0),
    w: int(v.w, 1, 12, 1),
    h: int(v.h, 1, 100, 1),
    settings: isObject(v.settings) ? v.settings : {},
    ...(desk && { desk }),
    ...(bar && { bar })
  }
}

const MAX_AUTO_APPS = 20
// Nom d'exe seul : tout caractère permis par Windows (« osu!.exe »), jamais de chemin.
export const isExeName = (v: unknown): v is string =>
  typeof v === 'string' && /^[^<>:"/\\|?*]{1,80}\.exe$/i.test(v)
const isTime = (v: unknown): v is string =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

export function parseAuto(v: unknown): AutoRules {
  if (!isObject(v)) return { apps: [], hours: null }
  const apps = Array.isArray(v.apps) ? v.apps.filter(isExeName).map((a) => a.toLowerCase()) : []
  const h = v.hours
  const days =
    isObject(h) && Array.isArray(h.days)
      ? [...new Set(h.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(
          (a, b) => a - b
        )
      : []
  const hours =
    isObject(h) && isTime(h.from) && isTime(h.to) && h.from !== h.to
      ? { from: h.from, to: h.to, days: days as number[] }
      : null
  return { apps: [...new Set(apps)].slice(0, MAX_AUTO_APPS), hours }
}

// Conversions du format des profils : MIGRATIONS[n] passe un profil de la version n à n + 1.
// Renommer un widget ou une clé de réglage, changer un type = ajouter une étape à la fin (avec
// test), ne jamais modifier une étape publiée. Exemple, widget « gif » renommé « animation » :
// l'étape parcourt p.widgets et remplace type 'gif' par 'animation'.
type Migration = (profile: Json) => Json
const MIGRATIONS: Migration[] = [
  (p) => p, // 0 → 1 : profils d'avant la numérotation, même format
  // 1 → 2 : une note par carte Notes. La première carte du profil garde l'ancienne note
  // (« main » du carnet) ; les autres, qui la partageaient, en reçoivent une nouvelle.
  (p) => {
    if (!Array.isArray(p.widgets)) return p
    let kept = false
    const widgets = p.widgets.map((w: unknown) => {
      if (!isObject(w) || w.type !== 'notes') return w
      const settings = isObject(w.settings) ? w.settings : {}
      if (kept || settings.own === true || typeof settings.note === 'string') return w
      kept = true
      return { ...w, settings: { ...settings, note: 'main' } }
    })
    return { ...p, widgets }
  }
]
export const PROFILE_VERSION = MIGRATIONS.length

// Applique les étapes manquantes. Profil d'une version plus récente : laissé tel quel (la
// validation garde ce qu'elle comprend, le reste est conservé).
export function migrateProfile(v: Json, steps: Migration[] = MIGRATIONS): Json {
  const from = int(v.version, 0, Number.MAX_SAFE_INTEGER, 0)
  let profile = v
  for (let n = from; n < steps.length; n++) profile = root(steps[n]!(profile))
  return { ...profile, version: Math.max(from, steps.length) }
}

export function parseProfile(raw: unknown): Profile {
  const v = migrateProfile(root(raw))
  if (!Array.isArray(v.widgets)) throw new Error('Profil invalide : liste de widgets attendue')
  const widgets = v.widgets.map(parseWidget).filter((w) => w !== null)
  // Un id en double casserait la grille : on garde la première occurrence.
  const unique = widgets.filter((w, i) => widgets.findIndex((o) => o.id === w.id) === i)
  return {
    ...v, // champs d'une autre version de Photon : gardés tels quels
    version: v.version as number,
    name:
      typeof v.name === 'string' && v.name.trim()
        ? v.name.trim().slice(0, MAX_PROFILE_NAME)
        : 'Principal',
    createdAt: num(v.createdAt, 0, Number.MAX_SAFE_INTEGER, 0),
    theme: isName(v.theme) ? v.theme : null,
    focus: v.focus === true,
    auto: parseAuto(v.auto),
    widgets: unique
  }
}
