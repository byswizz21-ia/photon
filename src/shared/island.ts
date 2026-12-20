// Îlot (src/main/island.ts) : ce que reçoit la fenêtre de l'îlot, et ses règles (testées).
import type { AppState, MusicCommand, PomodoroState, ToastLook } from './api'
import type { BarPatch } from './bar' // --- bar ---
import type { IslandLyrics } from './islandLyrics'
import type { IslandRule, IslandSettings } from './model'
import type { IslandWave } from './wave' // --- wave ---
import type { GlassPlace } from './glass' // --- glass ---
import type { TaskbarApp, TrayIcon } from './taskbar' // --- taskbar ---

// Activité affichée un moment dans l'îlot par une autre fonction de Photon (HUD, alertes…).
export interface IslandActivity {
  kind: string // origine, ex. « volume », « claude » (style libre côté îlot)
  title: string
  body?: string
  icon?: string // image en data URL, ou 1 à 2 caractères (émoji)
  progress?: number // 0 à 1 : barre de progression
  durationMs?: number // temps à l'écran (4 s par défaut), ignoré si sticky
  sticky?: boolean // reste jusqu'à hideIslandActivity(id)
  id?: string // même id = mise à jour de la même activité
}

export interface IslandShown {
  id: string
  kind: string
  title: string
  body: string
  icon: string
  progress: number | null
}

export interface IslandView {
  mode: Exclude<IslandRule, 'hide'>
  shape: IslandSettings['shape']
  show: IslandSettings['show']
  still: boolean // réduire les animations
  music: { title: string; artist: string; playing: boolean } | null
  pomodoro: PomodoroState
  countdown: { title: string; days: number } | null // widget Compte à rebours, ≤ 7 jours
  next: { title: string; start: number; allDay: boolean } | null // agenda, 24 h au plus
  activity: IslandShown | null
  // --- actions ---
  image: string // photon://images/<nom> : image ou GIF de la pilule, '' : aucune
  // --- music ---
  cover: string // pochette réduite (data URL ~80 px) : teinte, îlot du dock ; '' : accent du thème
  lyrics: IslandLyrics | null // paroles synchronisées du morceau (réglage « Paroles en direct »)
  // --- bar ---
  layout: IslandSettings['layout']
  dockLook: IslandSettings['dockLook']
  dockGlass: string // couleur du verre du dock (rgb avec opacité) ; '' : celle du look
  edge: IslandSettings['edge']
  height: number // px, hauteur de la barre
  autoHide: boolean // barre cachée tant que la souris ne touche pas le bord
}

export type IslandMusicCommand = Extract<MusicCommand, 'toggle' | 'next' | 'previous'>

export interface IslandApi {
  onView(callback: (view: IslandView) => void): () => void
  onLook(callback: (look: ToastLook) => void): () => void
  hover(inside: boolean): void // souris sur la pilule : la fenêtre capte les clics
  open(): void // ouvre (ou cache) Photon
  music(command: IslandMusicCommand): void
  // --- wave ---
  onWave(callback: (wave: IslandWave | null) => void): () => void // niveaux de l'onde musicale
  // --- actions ---
  wheel(steps: number): void // crans de molette (+ = plus fort) : volume
  pathForFile(file: File): string // fichier glissé depuis l'Explorateur → son chemin
  drop(paths: string[]): void // fichiers déposés sur l'îlot → Étagère (validés côté Windows)
  detach(): void // lecteur affiché → widget épinglé sur le bureau
  // --- bar ---
  onState(callback: (state: AppState) => void): () => void // état de Photon après chaque enregistrement
  barPatch(patch: BarPatch): void // geste fait dans la barre (ajout, rangement, largeur, réglages)
  // --- glass ---
  onGlass(callback: (place: GlassPlace) => void): () => void // place de la fenêtre, pour le verre
  // --- taskbar ---
  taskbar(): Promise<TaskbarApp[] | null> // apps de la barre des tâches ; null : pas de barre
  onTaskbar(callback: (apps: TaskbarApp[] | null) => void): () => void
  taskbarClick(id: string, middle: boolean): void // lancer, activer, réduire ; milieu : nouvelle instance
  taskbarWindow(hwnd: number): void // une fenêtre précise (liste au survol)
  taskbarStart(): void // menu Démarrer de Windows
  taskbarMenu(): void // clic droit sur Démarrer : menu de Photon
  taskbarAppMenu(id: string): void // clic droit sur une app : épingler, nouvelle fenêtre, fermer
  tray(): Promise<TrayIcon[] | null> // zone de notification ; null : barre de Windows gardée
  onTray(callback: (icons: TrayIcon[] | null) => void): () => void
  trayClick(id: string, button: 'left' | 'right' | 'double'): void // transmis à l'app
}

declare global {
  interface Window {
    island: IslandApi // fenêtre de l'îlot seulement
  }
}

export const ACTIVITY_MS = { default: 4000, min: 1000, max: 60_000 }
const MAX_ICON_BYTES = 200_000

const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : ''

// Activité venue d'ailleurs : bornée ici (textes, icône, progression). null : rien à montrer.
export function parseActivity(raw: unknown, fallbackId: string): IslandShown | null {
  if (typeof raw !== 'object' || raw === null) return null
  const v = raw as Record<string, unknown>
  const title = text(v.title, 120)
  if (!title) return null
  const icon =
    typeof v.icon === 'string' &&
    ((v.icon.startsWith('data:image/') && v.icon.length <= MAX_ICON_BYTES) ||
      [...v.icon].length <= 2)
      ? v.icon
      : ''
  const progress =
    typeof v.progress === 'number' && Number.isFinite(v.progress)
      ? Math.min(Math.max(v.progress, 0), 1)
      : null
  return {
    id: text(v.id, 100) || fallbackId,
    kind: text(v.kind, 40),
    title,
    body: text(v.body, 200),
    icon,
    progress
  }
}

export function activityMs(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(Math.max(raw, ACTIVITY_MS.min), ACTIVITY_MS.max)
    : ACTIVITY_MS.default
}

// Règle d'un écran. Fenêtre active listée dans les exceptions → sa règle ; sinon app en plein
// écran ('' : exe illisible) → sa règle si listée, sinon le réglage « plein écran » ; sinon affiché.
export function islandRule(
  settings: Pick<IslandSettings, 'fullscreen' | 'apps'>,
  fullscreenExe: string | undefined,
  frontExe: string | undefined
): IslandRule {
  const forced = frontExe ? settings.apps[frontExe] : undefined
  if (forced) return forced
  if (fullscreenExe === undefined) return 'show'
  return (fullscreenExe && settings.apps[fullscreenExe]) || settings.fullscreen
}
