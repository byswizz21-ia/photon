// Compagnon de bureau (src/main/companion.ts, src/renderer/companion/) : réglages, analyse de la
// réponse de l'outil des fenêtres (src/main/windows.cs) et « monde » où il marche : le haut
// visible des fenêtres, le sol, le plein écran. Logique pure, testée (companion.test.ts).
// Spec : design/compagnon/SPEC.md.

export interface CompanionSettings {
  enabled: boolean
  size: 's' | 'm' | 'l' // diamètre 32, 40 ou 56 px
}

export const defaultCompanion = (): CompanionSettings => ({ enabled: true, size: 'm' })

export const COMPANION_RADIUS: Record<CompanionSettings['size'], number> = { s: 16, m: 20, l: 28 }

export function parseCompanion(v: unknown): CompanionSettings {
  const c = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {}
  const d = defaultCompanion()
  return {
    enabled: c.enabled !== false,
    size: c.size === 's' || c.size === 'l' ? c.size : d.size
  }
}

// Fenêtre telle que l'outil la décrit, puis convertie en pixels d'Electron relatifs à l'écran.
export interface RawWin {
  h: number
  l: number
  t: number
  r: number
  b: number
  max: boolean
}

export interface WindowList {
  fg: number
  wins: RawWin[] // de la plus haute à la plus basse
}

// Réponse de « list » (non fiable) → liste, ou null si illisible.
export function parseWindowList(raw: string | null): WindowList | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    if (typeof v !== 'object' || v === null) return null
    const { fg, wins } = v as Record<string, unknown>
    if (!Array.isArray(wins)) return null
    const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
    return {
      fg: num(fg) ? fg : 0,
      wins: wins.filter(
        (w): w is RawWin =>
          typeof w === 'object' &&
          w !== null &&
          [w.h, w.l, w.t, w.r, w.b].every(num) &&
          w.r > w.l &&
          w.b > w.t &&
          typeof w.max === 'boolean'
      )
    }
  } catch {
    return null
  }
}

// Bord du haut visible d'une fenêtre : il y marche, accroché à `left` (bord gauche de la fenêtre).
export interface Platform {
  id: number // handle de la fenêtre
  x0: number
  x1: number
  y: number
  left: number
}

export interface CompanionWorld {
  width: number // écran, pixels d'Electron
  height: number
  floor: number // sol : bas de la zone utile
  platforms: Platform[]
  fg: number // fenêtre active
  hidden: boolean // une app en plein écran occupe l'écran
}

// wins : déjà en pixels d'Electron, relatifs à l'écran (0,0 en haut à gauche).
// Bord couvert par une fenêtre plus haute : retiré. Fenêtre agrandie ou bord hors de l'écran : pas
// de plateforme. Segment plus court que `min` : ignoré.
export function buildWorld(
  list: WindowList,
  width: number,
  height: number,
  floor: number,
  min: number
): CompanionWorld {
  const platforms: Platform[] = []
  let hidden = false
  list.wins.forEach((w, i) => {
    if (!w.max && w.l <= 0 && w.t <= 0 && w.r >= width && w.b >= height) hidden = true
    if (w.max || w.t <= 2 || w.t >= floor - 4) return
    let parts: [number, number][] = [[Math.max(0, w.l), Math.min(width, w.r)]]
    for (const above of list.wins.slice(0, i)) {
      if (above.t > w.t || above.b < w.t) continue
      parts = parts.flatMap(([a, b]): [number, number][] => {
        if (above.r <= a || above.l >= b) return [[a, b]]
        const left: [number, number][] = above.l > a ? [[a, above.l]] : []
        return above.r < b ? [...left, [above.r, b]] : left
      })
    }
    for (const [a, b] of parts)
      if (b - a >= min) platforms.push({ id: w.h, x0: a, x1: b, y: w.t, left: w.l })
  })
  return { width, height, floor, platforms, fg: list.fg, hidden }
}

// --- Pont du calque (src/preload/companion.ts) ---

export interface CompanionLook {
  accent: string // couleur CSS de l'accent du thème
  radius: number // rayon du corps, px
  reduced: boolean // réduire les animations
}

export type CompanionCommand = 'sleep' | 'hide' | 'show'

export interface CompanionApi {
  onWorld(callback: (world: CompanionWorld) => void): () => void
  onLook(callback: (look: CompanionLook) => void): () => void
  onCommand(callback: (command: CompanionCommand) => void): () => void
  hover(inside: boolean): void // souris sur le compagnon : le calque capte les clics
  menu(): void // clic droit sur lui
  active(on: boolean): void // éveillé et visible : le monde est relu ; sinon plus rien
}

declare global {
  interface Window {
    companion: CompanionApi // calque du compagnon seulement
  }
}
