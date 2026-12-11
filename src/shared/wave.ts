// Onde musicale de l'îlot (src/main/wave.ts, src/renderer/island/IslandWave.svelte) : le bord bas
// de la pilule ondule au rythme du son. Ici la logique pure : lissage du niveau, forme, faux
// signal du menu Debug. Idée reprise de l'« onde sonore » de Lucent Obsidian (MIT), réécrite.

// Ce que la fenêtre de l'îlot reçoit ~20 fois par seconde. null : silence (onde arrêtée).
export interface IslandWave {
  levels: number[] // crêtes 0 à 1 depuis l'envoi précédent, dans l'ordre (~60 par seconde)
  strength: number // réglage « Force », 0 à 2
}

export interface WaveState {
  avg: number // moyenne lente du niveau (~0,5 s)
  beat: number // gonflement actuel, 0 à 2
  phase: number // avancée des vagues
}

export const WAVE_REST: WaveState = { avg: 0, beat: 0, phase: 0 }
export const WAVE_POLL_MS = 50 // relevé du niveau par le process principal
export const WAVE_MAX_LEVELS = 120 // par message : au-delà, l'outil a pris du retard
export const WAVE_STRENGTH = { min: 0, max: 2, default: 1 }

const MAX_DT = 0.05
const RISE = 70 // montée rapide (coup de grosse caisse)
const FALL = 14 // descente plus douce

const ease = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate)

// Une image : niveau de crête du moment, dt en secondes. Silence (playing faux) : retour au repos.
export function stepWave(s: WaveState, level: number, playing: boolean, dt: number): WaveState {
  const t = Math.min(Math.max(dt, 0), MAX_DT)
  const v = Number.isFinite(level) ? Math.sqrt(Math.min(Math.max(level, 0), 1)) : 0
  const avg = s.avg + (v - s.avg) * ease(t, 4)
  const kick = Math.max(v - avg, 0)
  const target = playing ? Math.min(1.1 * v + 10 * kick, 2) : 0
  const beat = s.beat + (target - s.beat) * ease(t, target > s.beat ? RISE : FALL)
  // Les vagues filent plus vite à chaque coup ; phase bornée pour garder la précision.
  const phase = (s.phase + t * (1.6 + 30 * kick)) % 1000
  return { avg, beat, phase }
}

// Creux de 0 à 1 du bord en x (distance au centre), symétrique, plus fort au milieu.
export function waveDepth(x: number, halfWidth: number, phase: number): number {
  const ax = Math.sqrt(x * x + 40 * 40) // pas de pointe au centre
  const w1 = 0.5 + 0.5 * Math.sin(ax / 30 - 2.3 * phase)
  const w2 = 0.5 + 0.5 * Math.sin(ax / 62 + 1.1 * phase)
  const peaks = 0.6 * w1 * w1 + 0.4 * w2
  const spread = Math.abs(x) / (0.38 * Math.max(halfWidth, 1))
  return peaks * (0.15 + 0.85 * Math.exp(-spread * spread))
}

export interface WaveBox {
  width: number
  height: number
  radius: number // rayon des coins (pilule : moitié de la hauteur)
  squareTop: boolean // encoche : haut droit, sans bord
  inset: number // 0 : contour de la boîte ; 0,5 : trait d'1 px dedans
}

export interface WavePaths {
  fill: string // forme fermée (découpe du fond)
  outline: string // contour tracé (sans le haut pour l'encoche)
  edge: string // bord bas seul (liseré coloré)
}

const STEP = 4 // px entre deux points du bord bas
const r1 = (n: number): string => String(Math.round(n * 10) / 10)

// Pilule dont le bord bas descend de `amp` px au plus (0 : pilule au repos). Les coins arrondis
// ne bougent pas ; la vague s'éteint en douceur avant eux.
export function wavePaths(box: WaveBox, amp: number, phase: number): WavePaths {
  const i = box.inset
  const w = box.width - 2 * i
  const h = box.height - 2 * i
  const r = Math.max(0, Math.min(box.radius - i, h / 2, w / 2))
  const half = w / 2
  const flat = half - r // demi-longueur du bord bas droit
  const bottom: string[] = []
  for (let x = flat; x > -flat; x -= STEP) bottom.push(point(x))
  bottom.push(point(-flat))

  function point(x: number): string {
    const t = Math.min(Math.max((flat - Math.abs(x)) / Math.max(r, STEP), 0), 1)
    const fade = t * t * (3 - 2 * t)
    const y = i + h + Math.max(amp, 0) * fade * waveDepth(x, half, phase)
    return `${r1(i + half + x)} ${r1(y)}`
  }

  const right = `${r1(i + w)} ${r1(i + h - r)}`
  const left = `${r1(i)} ${r1(i + h - r)}`
  const arc = `A ${r1(r)} ${r1(r)} 0 0 1`
  const edge = `M ${bottom.join(' L ')}`
  const lower = `${right} ${arc} ${bottom.join(' L ')} ${arc} ${left}`
  const outline = box.squareTop
    ? `M ${r1(i + w)} ${r1(i)} L ${lower} L ${r1(i)} ${r1(i)}`
    : `M ${r1(i + r)} ${r1(i)} L ${r1(i + w - r)} ${r1(i)} ${arc} ${r1(i + w)} ${r1(i + r)} ` +
      `L ${lower} L ${r1(i)} ${r1(i + r)} ${arc} ${r1(i + r)} ${r1(i)}`
  return { fill: `${outline} Z`, outline: box.squareTop ? outline : `${outline} Z`, edge }
}

// Faux signal du menu Debug : ~120 BPM (grosse caisse sur le temps, charleston à contretemps,
// basse qui ondule), t en secondes.
export function fakeLevel(t: number): number {
  const kick = Math.exp(-(t % 0.5) / 0.09)
  const hat = Math.exp(-((t + 0.25) % 0.5) / 0.03)
  const bass = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 0.35)
  return Math.min(0.12 + 0.6 * kick + 0.15 * hat + 0.15 * bass, 1)
}

// Réponse de l'outil natif (« [0.12,0.5] ») : nombres bornés à 0–1, rien d'autre.
export function parseLevels(line: string | null): number[] {
  try {
    const raw = JSON.parse(line ?? 'null') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .slice(-WAVE_MAX_LEVELS)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .map((v) => Math.min(Math.max(v, 0), 1))
  } catch {
    return []
  }
}
