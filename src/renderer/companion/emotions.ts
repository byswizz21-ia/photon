// Émotions du compagnon : pistes de valeurs dans le temps, reprises de la planche
// (design/compagnon/companion.js, états « surpris » et « content »). Elles s'ajoutent au corps.

export type Emotion = 'surpris' | 'content'
type Ease = 'lin' | 'out' | 'sine' | 'rise' | 'fall' | 'spring'
type Key = [number, number, Ease?]
type Channel =
  'y' | 'sx' | 'sy' | 'eyeOpen' | 'eyeScale' | 'eyeArc' | 'halo' | 'haloScale' | 'ring' | 'ringOp'
export type EmotionPose = Partial<Record<Channel, number>>

function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  return (x) => {
    let lo = 0
    let hi = 1
    let t = x
    for (let i = 0; i < 22; i++) {
      const v = ((ax * t + bx) * t + cx) * t
      if (Math.abs(v - x) < 1e-5) break
      if (v < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return ((ay * t + by) * t + cy) * t
  }
}

// Ressort k 400, c 22 (dépassement ≈ 12 %), sur la durée réelle du segment.
function spring(u: number, ms: number): number {
  const w = 20
  const z = 22 / (2 * w)
  const t = (u * ms) / 1000
  const wd = w * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t))
}

const EASES: Record<Exclude<Ease, 'spring'>, (u: number) => number> = {
  lin: (u) => u,
  out: bezier(0.2, 0.8, 0.2, 1),
  sine: bezier(0.37, 0, 0.63, 1),
  rise: bezier(0.25, 0.46, 0.45, 0.94),
  fall: bezier(0.55, 0.085, 0.68, 0.53)
}

function sample(keys: Key[], t: number): number {
  let prev: Key | undefined
  for (const key of keys) {
    const [at, value, ease = 'lin'] = key
    if (t < at) {
      if (!prev) return value
      const [from, start] = prev
      const u = (t - from) / (at - from)
      const e = ease === 'spring' ? spring(u, at - from) : EASES[ease](u)
      return start + (value - start) * e
    }
    prev = key
  }
  return prev?.[1] ?? 0
}

const TRACKS: Record<
  Emotion,
  { dur: number; tracks: Partial<Record<Channel, Key[]>>; still: Channel[] }
> = {
  surpris: {
    dur: 1100,
    still: ['eyeScale', 'eyeOpen', 'halo', 'ringOp'],
    tracks: {
      sy: [
        [0, 1],
        [70, 0.82, 'out'],
        [220, 1.2, 'out'],
        [800, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [70, 1.12, 'out'],
        [220, 1.16, 'out'],
        [800, 1, 'spring']
      ],
      eyeScale: [
        [0, 1],
        [70, 1],
        [160, 1.35, 'out'],
        [650, 1.35],
        [900, 1, 'out']
      ],
      eyeOpen: [
        [0, 1],
        [60, 0.6, 'out'],
        [160, 1, 'out']
      ],
      ring: [
        [0, 1],
        [70, 1],
        [450, 2.4, 'out']
      ],
      ringOp: [
        [0, 0],
        [70, 0],
        [71, 0.9],
        [450, 0, 'out']
      ],
      halo: [
        [0, 0.6],
        [120, 1, 'out'],
        [600, 0.6, 'out']
      ]
    }
  },
  content: {
    dur: 1500,
    still: ['eyeArc', 'halo', 'haloScale'],
    tracks: {
      y: [
        [0, 0],
        [100, 0],
        [340, -16, 'rise'],
        [580, 0, 'fall']
      ],
      sy: [
        [0, 1],
        [100, 0.86, 'out'],
        [220, 1.14, 'out'],
        [380, 1.04, 'sine'],
        [560, 1.08, 'sine'],
        [610, 0.9, 'out'],
        [1000, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [100, 1.12, 'out'],
        [220, 0.9, 'out'],
        [380, 0.98, 'sine'],
        [560, 0.94, 'sine'],
        [610, 1.08, 'out'],
        [1000, 1, 'spring']
      ],
      eyeArc: [
        [0, 0],
        [80, 0],
        [200, 1, 'out'],
        [1200, 1],
        [1350, 0, 'out']
      ],
      halo: [
        [0, 0.6],
        [220, 1, 'out'],
        [1220, 1],
        [1500, 0.6, 'out']
      ],
      haloScale: [
        [0, 1],
        [220, 1.25, 'out'],
        [1220, 1.25],
        [1500, 1, 'out']
      ]
    }
  }
}

// Valeurs de l'émotion à t ms ; null quand elle est finie. Mouvement réduit : ni saut ni
// déformation, seulement les yeux et la lumière.
export function emotionAt(name: Emotion, t: number, reduced: boolean): EmotionPose | null {
  const e = TRACKS[name]
  if (t >= e.dur) return null
  const out: EmotionPose = {}
  for (const [channel, keys] of Object.entries(e.tracks) as [Channel, Key[]][])
    if (!reduced || e.still.includes(channel)) out[channel] = sample(keys, t)
  return out
}
