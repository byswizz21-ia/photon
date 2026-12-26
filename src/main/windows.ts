// Fenêtres de Windows pour le compagnon (design/compagnon/SPEC.md › Le monde des fenêtres) :
// lit l'outil natif windows.cs et convertit ses pixels physiques en pixels Electron.
import { screen } from 'electron'
import type { Bounds } from '../shared/model'
import { nativeTool } from './native'

const tool = nativeTool('Windows')
const WARM_UP_MS = 5000 // lancement de l'outil après le démarrage, pas pendant

// Coordonnées en pixels Electron (DIP) de l'écran virtuel.
export interface WinInfo {
  handle: string
  pid: number
  title: string
  className: string
  rect: Bounds // rectangle visible, sans l'ombre
  minimized: boolean
  maximized: boolean
  monitor: Bounds // écran de la fenêtre
  work: Bounds // sa zone de travail (sans la barre des tâches)
}

// Fenêtres de la plus haute à la plus basse.
export interface WindowList {
  foreground: string | null
  windows: WinInfo[]
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// Rectangle de taille non nulle, sinon null.
function parseRect(v: unknown): Bounds | null {
  if (!isObject(v)) return null
  const { x, y, width, height } = v
  if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) return null
  if (width <= 0 || height <= 0) return null
  return { x, y, width, height }
}

function parseWindow(v: unknown, toDip: (r: Bounds) => Bounds): WinInfo | null {
  if (!isObject(v)) return null
  const rect = parseRect(v)
  const monitor = parseRect(v.monitor)
  const work = parseRect(v.work)
  if (typeof v.handle !== 'string' || !v.handle || !isNumber(v.pid)) return null
  if (!rect || !monitor || !work) return null
  if (typeof v.minimized !== 'boolean' || typeof v.maximized !== 'boolean') return null
  return {
    handle: v.handle,
    pid: v.pid,
    title: typeof v.title === 'string' ? v.title : '',
    className: typeof v.class === 'string' ? v.class : '',
    rect: toDip(rect),
    minimized: v.minimized,
    maximized: v.maximized,
    monitor: toDip(monitor),
    work: toDip(work)
  }
}

// Réponse de `list` → fenêtres en pixels Electron. null : outil indisponible, erreur ou JSON
// illisible. Une fenêtre mal formée est ignorée, les autres restent.
export function parseWindowList(
  raw: string | null,
  toDip: (r: Bounds) => Bounds
): WindowList | null {
  if (raw === null) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObject(data) || !Array.isArray(data.windows)) return null
  return {
    foreground: typeof data.foreground === 'string' && data.foreground ? data.foreground : null,
    windows: data.windows.map((w) => parseWindow(w, toDip)).filter((w): w is WinInfo => w !== null)
  }
}

// Une seule lecture en cours dans l'outil : un appel qui arrive pendant une lecture lente attend
// la même réponse au lieu d'empiler une commande de plus.
let pending: Promise<string | null> | null = null

// null si l'outil ne répond pas en `wait` ms (lancement, Windows chargé).
export async function listWindows(wait = 150): Promise<WindowList | null> {
  pending ??= tool.send(`list ${process.pid}`).finally(() => {
    pending = null
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), wait)
  })
  const raw = await Promise.race([pending, late])
  clearTimeout(timer)
  return parseWindowList(raw, (r) => screen.screenToDipRect(null, r))
}

// Le prochain clic sur ce calque arrive entier (windows.cs › Arm) : à poser quand le calque se met
// à capter la souris et après chaque clic, la marque ne servant qu'une fois.
export function armClick(handle: string): void {
  if (/^\d+$/.test(handle)) void tool.send(`arm ${handle}`)
}

// Nom de l'app d'une fenêtre (« Google Chrome »), jamais son titre ; '' : illisible.
export async function appName(handle: string): Promise<string> {
  if (!/^\d+$/.test(handle)) return ''
  try {
    const name: unknown = JSON.parse((await tool.send(`app ${handle}`, 1000)) ?? 'null')
    return typeof name === 'string' ? name.slice(0, 80) : ''
  } catch {
    return ''
  }
}

// Rend le premier plan à une fenêtre (windows.cs › Activate). false : fermée, cachée, réduite,
// refusée par Windows ou outil indisponible.
export async function activate(handle: string): Promise<boolean> {
  if (!/^\d+$/.test(handle)) return false
  return (await tool.send(`activate ${handle}`, 1000)) === 'true'
}

// Clic gauche depuis l'appel précédent (windows.cs › Clicked) : étapes « clic » du mode prof.
export const leftClicked = async (): Promise<boolean> =>
  (await tool.send('clicked', 1000)) === 'true'

export function startWindows(): void {
  setTimeout(tool.start, WARM_UP_MS)
}
