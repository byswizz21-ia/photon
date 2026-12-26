// Pistes des émotions et du sommeil, et leur échantillonnage.
// Valeurs reprises de ST dans design/compagnon/companion.js (L119–420, règles réduites L561–591).

import type { CompanionEmotion } from '../../shared/api'
import type { Pose } from './pose'
import { type Key, sampleTrack, SPRING_EASES } from './springs'

export type Emotion = CompanionEmotion | 'stretch' | 'asleep'

// x/y = DÉCALAGES en px (y négatif = haut) ; done : une émotion « once » est finie.
export interface EmotionPose {
  pose: Partial<Pose>
  done: boolean
}

type Track = keyof Pose
type Tracks = Partial<Record<Track, readonly Key[]>>

interface Def {
  loop: readonly [from: number, to: number] | null // null : jouée une fois
  dur: number
  tracks: Tracks
}

// Rayon pour lequel les décalages x/y de la planche sont réglés.
const PLATE_RADIUS = 20

// Aller-retour sinus entre a et b, demi-période par demi-période.
function wave(period: number, a: number, b: number, total: number): Key[] {
  const k: Key[] = [[0, a]]
  const n = Math.round(total / (period / 2))
  for (let i = 1; i <= n; i++) k.push([(i * period) / 2, i % 2 ? b : a, 'sine'])
  return k
}

// Décale une clé de piste dans le temps.
const later =
  (ms: number) =>
  ([t, v, e]: Key): Key =>
    e ? [t + ms, v, e] : [t + ms, v]

const DEFS: Record<Emotion, Def> = {
  // 2.1 Neutre : respiration de Posé (1.1), halo stable
  neutral: {
    loop: [0, 4000],
    dur: 4000,
    tracks: {
      sy: wave(4000, 0.97, 1.03, 4000),
      sx: wave(4000, 1.015, 0.985, 4000),
      halo: [[0, 0.6]],
      haloScale: [[0, 1]]
    }
  },
  // 2.2 Content : petit saut, yeux en arc, halo fort
  happy: {
    loop: null,
    dur: 1500,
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
  },
  // 2.3 Réfléchit : reflet qui tourne, étincelle, regard en haut, pulsation
  thinking: {
    loop: [0, 4800],
    dur: 4800,
    tracks: {
      spin: [
        [0, 0],
        [4800, 720, 'lin']
      ],
      spark: [[0, 1]],
      gx: [
        [0, 0.7],
        [2200, 0.7],
        [2400, -0.7, 'glide'],
        [4600, -0.7],
        [4800, 0.7, 'glide']
      ],
      gy: [[0, -0.9]],
      halo: wave(1200, 0.5, 0.8, 4800),
      haloScale: wave(1200, 1, 1.1, 4800),
      sy: wave(1200, 1, 1.02, 4800)
    }
  },
  // 2.4 Surpris : écrasement, gonfle, grands yeux, éclair
  surprised: {
    loop: null,
    dur: 1100,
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
      gy: [
        [0, 0],
        [160, -0.3, 'out'],
        [900, 0, 'glide']
      ],
      ring: [
        [0, 1],
        [70, 1],
        [450, 2.4, 'out']
      ],
      ringOp: [
        [0, 0],
        [70, 0],
        [71, 0.9, 'step'],
        [450, 0, 'out']
      ],
      halo: [
        [0, 0.6],
        [120, 1, 'out'],
        [600, 0.6, 'out']
      ]
    }
  },
  // 2.5 Inquiet : teinte orange, tremblement, regard vers la bulle
  worried: {
    loop: [300, 1900],
    dur: 1900,
    tracks: {
      warn: [
        [0, 0],
        [300, 0.85, 'out']
      ],
      x: [
        [0, 0],
        [300, 0],
        [340, 1.2, 'lin'],
        [380, -1.2, 'lin'],
        [420, 1, 'lin'],
        [460, -1, 'lin'],
        [500, 0.6, 'lin'],
        [540, 0, 'lin'],
        [1900, 0]
      ],
      gx: [
        [0, 0],
        [200, 0.85, 'out']
      ],
      gy: [
        [0, 0],
        [200, -0.75, 'out']
      ],
      sy: [
        [0, 1],
        [300, 0.96, 'out'],
        [700, 0.99, 'sine'],
        [1100, 0.96, 'sine'],
        [1500, 0.99, 'sine'],
        [1900, 0.96, 'sine']
      ],
      sx: [
        [0, 1],
        [300, 1.02, 'out'],
        [700, 1.005, 'sine'],
        [1100, 1.02, 'sine'],
        [1500, 1.005, 'sine'],
        [1900, 1.02, 'sine']
      ],
      halo: [
        [0, 0.6],
        [300, 0.7, 'out']
      ]
    }
  },
  // 2.6 Erreur : retombe, s'aplatit, yeux en croix, teinte rouge
  error: {
    loop: null,
    dur: 1800,
    tracks: {
      y: [
        [0, 0],
        [110, -6, 'rise'],
        [260, 0, 'fall']
      ],
      sy: [
        [0, 1],
        [110, 1.06, 'out'],
        [250, 1.04, 'fall'],
        [290, 0.7, 'out'],
        [1300, 0.78, 'sine'],
        [1700, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [110, 0.96, 'out'],
        [250, 0.98, 'fall'],
        [290, 1.26, 'out'],
        [1300, 1.2, 'sine'],
        [1700, 1, 'spring']
      ],
      eyeCross: [
        [0, 0],
        [260, 0],
        [290, 1, 'step'],
        [1290, 1],
        [1400, 0, 'out']
      ],
      err: [
        [0, 0],
        [260, 0],
        [380, 0.85, 'out'],
        [1290, 0.85],
        [1700, 0, 'out']
      ],
      halo: [
        [0, 0.6],
        [290, 0.35, 'out'],
        [1290, 0.35],
        [1700, 0.6, 'out']
      ],
      gy: [
        [0, 0],
        [290, 0.3, 'out'],
        [1500, 0, 'glide']
      ]
    }
  },
  // Curieux : penche la tête, yeux agrandis
  curious: {
    loop: null,
    dur: 1900,
    tracks: {
      rot: [
        [0, 0],
        [350, 13, 'spring'],
        [1450, 13],
        [1850, 0, 'out']
      ],
      eyeScale: [
        [0, 1],
        [250, 1.2, 'out'],
        [1450, 1.2],
        [1800, 1, 'out']
      ],
      sy: [
        [0, 1],
        [250, 1.05, 'out'],
        [1450, 1.05],
        [1850, 1, 'out']
      ],
      halo: [
        [0, 0.6],
        [300, 0.8, 'out'],
        [1450, 0.8],
        [1900, 0.6, 'out']
      ]
    }
  },
  // Câlin : se balance doucement, yeux fermés de bonheur (cœurs : fx.ts)
  love: {
    loop: null,
    dur: 2400,
    tracks: {
      rot: [
        [0, 0],
        [350, 9, 'glide'],
        [950, -9, 'glide'],
        [1550, 8, 'glide'],
        [2200, 0, 'glide']
      ],
      eyeArc: [
        [0, 0],
        [180, 1, 'out'],
        [2100, 1],
        [2350, 0, 'out']
      ],
      sy: wave(1200, 1, 1.05, 2400),
      halo: [
        [0, 0.6],
        [300, 1, 'out'],
        [2000, 1],
        [2400, 0.6, 'out']
      ],
      haloScale: [
        [0, 1],
        [300, 1.25, 'out'],
        [2000, 1.25],
        [2400, 1, 'out']
      ]
    }
  },
  // Tournis : vacille, regard qui tourne (étoiles : fx.ts)
  dizzy: {
    loop: null,
    dur: 2400,
    tracks: {
      rot: [
        [0, 0],
        [300, 14, 'glide'],
        [750, -12, 'glide'],
        [1200, 9, 'glide'],
        [1650, -6, 'glide'],
        [2300, 0, 'glide']
      ],
      gx: [[0, 0], ...wave(600, 0.9, -0.9, 1800).map(later(150)), [2400, 0]],
      gy: [[0, 0], ...wave(600, 0.8, -0.8, 1800).map(later(300)), [2400, 0]],
      eyeScale: [
        [0, 1],
        [200, 1.15, 'out'],
        [2000, 1.15],
        [2400, 1, 'out']
      ],
      sy: wave(800, 1, 0.94, 2400)
    }
  },
  // Salto : s'accroupit, saute, tour complet, atterrit. 360° et 0° : même image.
  flip: {
    loop: null,
    dur: 1250,
    tracks: {
      y: [
        [0, 0],
        [180, 0],
        [460, -34, 'rise'],
        [740, 0, 'fall']
      ],
      rot: [
        [0, 0],
        [180, 0],
        [740, 360, 'sine'],
        [741, 0]
      ],
      sy: [
        [0, 1],
        [160, 0.74, 'out'],
        [260, 1.14, 'out'],
        [460, 1, 'sine'],
        [740, 1.06, 'sine'],
        [800, 0.78, 'out'],
        [1200, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [160, 1.2, 'out'],
        [260, 0.9, 'out'],
        [460, 1, 'sine'],
        [740, 0.96, 'sine'],
        [800, 1.18, 'out'],
        [1200, 1, 'spring']
      ],
      eyeArc: [
        [0, 0],
        [780, 0],
        [860, 1, 'out'],
        [1100, 1],
        [1230, 0, 'out']
      ]
    }
  },
  // Coucou : deux petits sauts penchés d'un côté puis de l'autre
  hello: {
    loop: null,
    dur: 1500,
    tracks: {
      y: [
        [0, 0],
        [220, -8, 'rise'],
        [440, 0, 'fall'],
        [660, -8, 'rise'],
        [880, 0, 'fall']
      ],
      rot: [
        [0, 0],
        [220, 13, 'out'],
        [660, -13, 'glide'],
        [1250, 0, 'spring']
      ],
      sy: [
        [0, 1],
        [220, 1.07, 'out'],
        [470, 0.9, 'out'],
        [660, 1.07, 'out'],
        [910, 0.9, 'out'],
        [1300, 1, 'spring']
      ],
      eyeArc: [
        [0, 0],
        [120, 1, 'out'],
        [1100, 1],
        [1350, 0, 'out']
      ]
    }
  },
  // Fête : trois sauts de plus en plus hauts, yeux en arc (confettis : fx.ts)
  cheer: {
    loop: null,
    dur: 2000,
    tracks: {
      y: [
        [0, 0],
        [120, 0],
        [320, -14, 'rise'],
        [520, 0, 'fall'],
        [740, -20, 'rise'],
        [960, 0, 'fall'],
        [1220, -27, 'rise'],
        [1480, 0, 'fall']
      ],
      sy: [
        [0, 1],
        [110, 0.8, 'out'],
        [230, 1.14, 'out'],
        [500, 1.06, 'sine'],
        [550, 0.86, 'out'],
        [660, 1.14, 'out'],
        [940, 1.06, 'sine'],
        [990, 0.84, 'out'],
        [1110, 1.16, 'out'],
        [1460, 1.06, 'sine'],
        [1520, 0.8, 'out'],
        [1950, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [110, 1.16, 'out'],
        [230, 0.9, 'out'],
        [500, 0.96, 'sine'],
        [550, 1.12, 'out'],
        [660, 0.9, 'out'],
        [940, 0.96, 'sine'],
        [990, 1.13, 'out'],
        [1110, 0.89, 'out'],
        [1460, 0.96, 'sine'],
        [1520, 1.16, 'out'],
        [1950, 1, 'spring']
      ],
      rot: [
        [0, 0],
        [320, -8, 'out'],
        [740, 9, 'glide'],
        [1220, -6, 'glide'],
        [1500, 0, 'glide']
      ],
      eyeArc: [
        [0, 0],
        [160, 1, 'out'],
        [1750, 1],
        [1950, 0, 'out']
      ],
      halo: [
        [0, 0.6],
        [220, 1, 'out'],
        [1600, 1],
        [2000, 0.6, 'out']
      ]
    }
  },
  // S'étire : grandit les yeux fermés, puis retombe
  stretch: {
    loop: null,
    dur: 2100,
    tracks: {
      sy: [
        [0, 1],
        [250, 0.86, 'glide'],
        [900, 1.24, 'glide'],
        [1350, 1.22],
        [1500, 0.9, 'out'],
        [2050, 1, 'spring']
      ],
      sx: [
        [0, 1],
        [250, 1.1, 'glide'],
        [900, 0.86, 'glide'],
        [1350, 0.87],
        [1500, 1.08, 'out'],
        [2050, 1, 'spring']
      ],
      eyeOpen: [
        [0, 1],
        [300, 0, 'out'],
        [1450, 0],
        [1700, 1, 'out']
      ],
      eyeLine: [
        [0, 0],
        [200, 0],
        [400, 1, 'out'],
        [1400, 1],
        [1550, 0, 'out']
      ]
    }
  },
  // 1.2 Endormi : endormissement 900 ms puis boucle, yeux en trait, aplati, halo faible
  asleep: {
    loop: [900, 6100],
    dur: 6100,
    tracks: {
      eyeOpen: [
        [0, 1],
        [500, 0, 'glide']
      ],
      eyeLine: [
        [0, 0],
        [300, 0],
        [600, 1, 'out']
      ],
      gy: [
        [0, 0],
        [600, 0.3, 'glide']
      ],
      sy: [
        [0, 1],
        [900, 0.86, 'glide'],
        [3500, 0.89, 'sine'],
        [6100, 0.86, 'sine']
      ],
      sx: [
        [0, 1],
        [900, 1.1, 'glide'],
        [3500, 1.08, 'sine'],
        [6100, 1.1, 'sine']
      ],
      halo: [
        [0, 0.6],
        [900, 0.2, 'glide'],
        [3500, 0.28, 'sine'],
        [6100, 0.2, 'sine']
      ]
    }
  }
}

export const EMOTION_LOOPS: Record<Emotion, boolean> = {
  neutral: true,
  happy: false,
  thinking: true,
  surprised: false,
  worried: true,
  error: false,
  curious: false,
  love: false,
  dizzy: false,
  flip: false,
  hello: false,
  cheer: false,
  stretch: false,
  asleep: true
}

// Mouvement réduit : ni rotation, ni saut, ni secousse ; échelles bornées, ressorts → « out ».
const DROPPED: ReadonlySet<Track> = new Set(['rot', 'spin', 'ring', 'x', 'y'])
const SCALES: ReadonlySet<Track> = new Set(['sx', 'sy', 'sc'])
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

function reduceDef(d: Def): Def {
  const tracks: Tracks = {}
  for (const name of Object.keys(d.tracks) as Track[]) {
    const keys = d.tracks[name]
    if (!keys || DROPPED.has(name)) continue
    tracks[name] = keys.map(([t, v, e]): Key => {
      let value = v
      if (SCALES.has(name)) value = 1 + clamp(v - 1, -0.03, 0.03)
      else if (name === 'haloScale') value = 1 + clamp(v - 1, -0.06, 0.06)
      const ease = e && SPRING_EASES.has(e) ? 'out' : e
      return ease ? [t, value, ease] : [t, value]
    })
  }
  return { ...d, tracks }
}

const REDUCED = Object.fromEntries(
  (Object.keys(DEFS) as Emotion[]).map((e) => [e, reduceDef(DEFS[e])])
) as Record<Emotion, Def>

// Temps dans la piste : boucle sur [from, to] après la première fois, ou tenue à la fin.
function localTime(d: Def, t: number): { t: number; done: boolean } {
  const el = Math.max(0, t)
  if (!d.loop) return { t: Math.min(el, d.dur), done: el >= d.dur }
  const [a, b] = d.loop
  if (el < b || b <= a) return { t: el, done: false }
  return { t: a + ((el - b) % (b - a)), done: false }
}

// Surcouche de pose : seules les propriétés animées par l'émotion, x/y à l'échelle de radius.
export function emotionPose(
  emotion: Emotion,
  t: number,
  reduced: boolean,
  radius: number
): EmotionPose {
  const d = (reduced ? REDUCED : DEFS)[emotion]
  const time = localTime(d, t)
  const pose: Partial<Pose> = {}
  for (const name of Object.keys(d.tracks) as Track[]) {
    const keys = d.tracks[name]
    if (!keys) continue
    const v = sampleTrack(keys, time.t)
    pose[name] = name === 'x' || name === 'y' ? (v * radius) / PLATE_RADIUS : v
  }
  return { pose, done: time.done }
}
