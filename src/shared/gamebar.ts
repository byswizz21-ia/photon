// Barre de jeu : réglages, mesures envoyées à sa fenêtre et règles pures (testées sans Windows).
// Fenêtre : src/main/gamebar.ts ; affichage : src/renderer/gamebar/.

export const GAMEBAR_ITEMS = {
  fps: 'FPS',
  cpu: 'CPU',
  gpu: 'GPU',
  ram: 'RAM',
  cpuTemp: 'Temp. CPU',
  gpuTemp: 'Temp. GPU',
  net: 'Réseau'
} as const
export type GameBarItem = keyof typeof GAMEBAR_ITEMS

export type GameBarCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export const GAMEBAR_CORNERS: readonly GameBarCorner[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
]

// Pas de Win+Alt+… : pris par la Xbox Game Bar (Win+Alt+R enregistre, Win+Alt+G…).
export const GAMEBAR_SHORTCUTS = ['Alt+Shift+G', 'Ctrl+Alt+G', 'Ctrl+Shift+F10'] as const

export interface GameBarSettings {
  enabled: boolean // fonction active (désactivée par défaut : fenêtre en plus)
  trigger: 'fullscreen' | 'apps' // app au premier plan en plein écran, ou une des apps listées
  apps: string[] // exécutables en minuscules, ex. « valorant.exe »
  corner: GameBarCorner
  opacity: number // 0,3 à 1
  scale: number // taille, 0,8 à 1,6
  items: GameBarItem[] // dans l'ordre d'affichage
  background: boolean // pastille sombre derrière les chiffres
  shortcut: string // afficher / cacher à la main
}

export const defaultGameBar = (): GameBarSettings => ({
  enabled: false,
  trigger: 'fullscreen',
  apps: [],
  corner: 'top-left',
  opacity: 0.9,
  scale: 1,
  items: ['fps', 'cpu', 'gpu', 'ram'],
  background: true,
  shortcut: GAMEBAR_SHORTCUTS[0]
})

// État du compteur FPS : mesuré, droits manquants (session ETW refusée) ou indisponible.
export type FpsState = 'ok' | 'denied' | 'error'

// Mesures d'un tour, null = inconnue. Débits en octets/s, RAM en octets.
export interface GameBarStats {
  fps: number | null
  fpsState: FpsState
  cpu: number | null
  gpu: number | null
  ramUsed: number | null
  ramTotal: number | null
  cpuTemp: number | null
  gpuTemp: number | null
  down: number | null
  up: number | null
}

// Apparence envoyée avec chaque tour : la fenêtre ne lit aucun réglage elle-même.
export interface GameBarView {
  stats: GameBarStats
  items: GameBarItem[]
  corner: GameBarCorner
  opacity: number
  scale: number
  background: boolean
}

export interface GameBarApi {
  onView(callback: (view: GameBarView) => void): () => void
}

declare global {
  interface Window {
    gamebar: GameBarApi // fenêtre de la barre de jeu seulement
  }
}

// Fenêtre au premier plan, vue par l'outil natif (src/main/gamebar.cs).
export interface Foreground {
  pid: number
  exe: string
  fullscreen: boolean
}

// Afficher la barre ? Choix manuel (raccourci) d'abord, valable tant que l'app au premier plan
// ne change pas ; sinon la règle : plein écran, ou app de la liste.
export function shouldShow(
  settings: Pick<GameBarSettings, 'trigger' | 'apps'>,
  fg: Foreground | null,
  manual: boolean | null
): boolean {
  if (manual !== null) return manual
  if (!fg) return false
  return settings.trigger === 'apps' ? settings.apps.includes(fg.exe) : fg.fullscreen
}

const WINDOW_MS = 1000 // FPS moyen sur la dernière seconde reçue

// Images par seconde à partir de l'âge (ms) des images présentées. Les événements arrivent avec
// jusqu'à ~1 s de retard (vidage des tampons ETW) : on mesure sur la seconde qui précède la
// dernière image reçue, entre la 1re et la dernière image (n images = n - 1 intervalles).
// null : moins de deux images (l'app ne dessine rien, ou rien depuis 2 s).
export function fpsFromAges(ages: readonly number[]): number | null {
  if (ages.length < 2) return null
  const newest = Math.min(...ages)
  const recent = ages.filter((age) => age - newest <= WINDOW_MS)
  if (recent.length < 2) return null
  const span = Math.max(...recent) - newest
  return span > 0 ? ((recent.length - 1) * 1000) / span : null
}

// Réponse « 12.5 29.1 … » de la commande frames ; « off » ou illisible : null.
export function parseAges(reply: string | null): number[] | null {
  if (reply === null || reply === 'off' || reply.startsWith('error')) return null
  return reply
    .split(' ')
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0)
}
