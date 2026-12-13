// Courbes d'animation : Bézier, ressorts, pistes à clés.
// Port fidèle de design/compagnon/companion.js (L11–52, L532–548).

export type EaseName =
  'lin' | 'out' | 'glide' | 'sine' | 'fall' | 'rise' | 'step' | 'spring' | 'wobble' | 'soft'

// Clé de piste : instant (ms), valeur, courbe pour arriver à cette clé.
export type Key = readonly [t: number, value: number, ease?: EaseName]

export interface Point {
  x: number
  y: number
}

export interface SpringState {
  x: number
  v: number
}

// cubic-bezier CSS : renvoie y pour un x dans [0, 1] (recherche par dichotomie).
export function bezier(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const fx = (t: number): number => ((ax * t + bx) * t + cx) * t
  const fy = (t: number): number => ((ay * t + by) * t + cy) * t
  return (x) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let lo = 0
    let hi = 1
    let t = x
    for (let i = 0; i < 22; i++) {
      const v = fx(t)
      if (Math.abs(v - x) < 1e-5) break
      if (v < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return fy(t)
  }
}

// Réponse d'un ressort amorti (masse 1) parti de 0 vers 1, t en secondes.
export function springF(k: number, c: number): (t: number) => number {
  const w = Math.sqrt(k)
  const z = c / (2 * w)
  return (t) => {
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z)
      return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t))
    }
    return 1 - Math.exp(-w * t) * (1 + w * t)
  }
}

// Courbe à ressort sur un segment de d ms : u = progression 0..1, 1 exactement à la fin.
function springEase(k: number, c: number): { f(u: number, d: number): number } {
  const s = springF(k, c)
  return { f: (u, d) => (u >= 1 ? 1 : s((u * d) / 1000)) }
}

function plain(f: (u: number) => number): { f(u: number, d: number): number } {
  return { f: (u) => f(u) }
}

export const EASES: Record<EaseName, { f(u: number, d: number): number }> = {
  lin: plain((u) => u),
  out: plain(bezier(0.2, 0.8, 0.2, 1)),
  glide: plain(bezier(0.65, 0, 0.35, 1)),
  sine: plain(bezier(0.37, 0, 0.63, 1)),
  fall: plain(bezier(0.55, 0.085, 0.68, 0.53)),
  rise: plain(bezier(0.25, 0.46, 0.45, 0.94)),
  step: plain((u) => (u >= 1 ? 1 : 0)),
  spring: springEase(400, 22),
  wobble: springEase(180, 12),
  soft: springEase(120, 22)
}

// Courbes à ressort : remplacées par « out » en mouvement réduit.
export const SPRING_EASES: ReadonlySet<EaseName> = new Set(['spring', 'wobble', 'soft'])

// Valeur d'une piste à l'instant t (ms) : tenue avant la 1re clé et après la dernière.
export function sampleTrack(keys: readonly Key[], t: number): number {
  const first = keys[0]
  if (!first) return 0
  if (t <= first[0]) return first[1]
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i]
    const p = keys[i - 1]
    if (!k || !p) continue
    if (t < k[0]) {
      const d = k[0] - p[0]
      const u = d > 0 ? (t - p[0]) / d : 1
      return p[1] + (k[1] - p[1]) * EASES[k[2] ?? 'lin'].f(u, d)
    }
  }
  const last = keys[keys.length - 1] ?? first
  return last[1]
}

// Bézier cubique partie de (0, 0) : p3 = arrivée.
export function bez3(p1: Point, p2: Point, p3: Point, u: number): Point {
  const v = 1 - u
  const a = 3 * v * v * u
  const b = 3 * v * u * u
  const c = u * u * u
  return { x: a * p1.x + b * p2.x + c * p3.x, y: a * p1.y + b * p2.y + c * p3.y }
}

const MAX_SUBSTEP = 1 / 240

// Avance un ressort amorti (masse 1) vers target pendant dt secondes.
// Euler semi-implicite par sous-pas de 1/240 s au plus : stable même si l'image tarde.
export function stepSpring(s: SpringState, target: number, k: number, c: number, dt: number): void {
  if (!(dt > 0)) return
  const n = Math.ceil(dt / MAX_SUBSTEP)
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (-k * (s.x - target) - c * s.v) * h
    s.x += s.v * h
  }
}
