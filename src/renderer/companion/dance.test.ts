import { describe, expect, test } from 'vitest'
import {
  createDance,
  type Dance,
  dance,
  danceRate,
  type DanceEvents,
  type DanceInput,
  grooveBounds
} from './dance'
import { GROOVE_BANDS, type GrooveFrame, type Mood } from './groove'
import { BASE_POSE, type Figure } from './pose'
import { TUNING } from './tuning'

const R = 20
const X = 500
const Y = 400
const STEP = 1000 / 60
const G = TUNING.groove

function makeFigure(): Figure {
  return {
    pose: { ...BASE_POSE, x: X, y: Y, piv: 1 },
    radius: R,
    trail: [],
    stretch: null,
    zzz: null
  }
}

// Image d'écoute écrite à la main : musique présente, aucun battement.
function music(over: Partial<GrooveFrame> = {}): GrooveFrame {
  return {
    level: 0.6,
    bass: 0.6,
    bands: new Array<number>(GROOVE_BANDS).fill(0.5),
    beat: false,
    strength: 0,
    beatMs: 500,
    phase: 1,
    count: 0,
    drop: false,
    mood: 'groove',
    silent: false,
    ...over
  }
}

// Morceau régulier : un battement toutes les beatMs, à partir de t = 0.
function beats(
  mood: Mood,
  beatMs = 500,
  strength = 1
): (t: number, over?: Partial<GrooveFrame>) => GrooveFrame {
  let count = 0
  let last = -Infinity
  return (t, over = {}) => {
    const beat = t - last >= beatMs
    if (beat) {
      last = t
      count++
    }
    return music({
      beat,
      strength,
      beatMs,
      count,
      phase: Math.min(1, (t - last) / beatMs),
      mood,
      ...over
    })
  }
}

interface Step {
  fig: Figure
  ev: DanceEvents
  t: number
}

// Joue la danse image par image de t0 à t1 (ms) ; input() donne ce qui change.
function play(
  d: Dance,
  t0: number,
  t1: number,
  input: (t: number) => Partial<DanceInput>,
  each?: (s: Step) => void
): Step {
  let s: Step = { fig: makeFigure(), ev: { drop: false, hop: false }, t: t0 }
  for (let t = t0; t < t1; t += STEP) {
    const fig = makeFigure()
    const ev = dance(d, fig, {
      now: t,
      dt: STEP / 1000,
      frame: null,
      playing: true,
      perched: true,
      asleep: false,
      quiet: false,
      reduced: false,
      ...input(t)
    })
    s = { fig, ev, t }
    each?.(s)
  }
  return s
}

describe('casque', () => {
  test('tombe d’en haut, se pose, puis s’envole quand la musique s’arrête', () => {
    const d = createDance()
    const first = play(d, 0, STEP, () => ({}))
    expect(first.fig.groove?.phones ?? 0).toBeLessThan(0.2)
    let max = 0
    const on = play(
      d,
      STEP,
      1500,
      () => ({}),
      (s) => {
        max = Math.max(max, s.fig.groove?.phones ?? 0)
      }
    )
    expect(max).toBeGreaterThan(1) // petit rebond en se posant
    expect(on.fig.groove?.phones).toBeCloseTo(1, 1)
    const off = play(d, 1500, 3500, () => ({ playing: false }))
    expect(off.fig.groove).toBeUndefined()
    expect(danceRate(d)).toBe(0)
  })

  test('endormi : casque gardé, aucune danse', () => {
    const d = createDance()
    const song = beats('wild')
    let lift = 0
    let rot = 0
    const s = play(
      d,
      0,
      3000,
      (t) => ({ asleep: true, frame: song(t) }),
      (st) => {
        lift = Math.max(lift, Y - st.fig.pose.y)
        rot = Math.max(rot, Math.abs(st.fig.pose.rot))
        expect(st.ev.hop || st.ev.drop).toBe(false)
      }
    )
    expect(s.fig.groove?.phones).toBeCloseTo(1, 1)
    expect(s.fig.groove?.ring ?? 0).toBeLessThan(0.01)
    expect(lift).toBeLessThan(0.01)
    expect(rot).toBeLessThan(0.01)
  })
})

describe('mouvement réduit', () => {
  test('casque posé ou retiré d’un coup, pose intacte', () => {
    const d = createDance()
    const song = beats('wild')
    const base = makeFigure().pose
    play(
      d,
      0,
      2000,
      (t) => ({ reduced: true, frame: song(t, { drop: t > 1000 }) }),
      (s) => {
        expect(s.fig.pose).toEqual(base)
        expect(s.fig.groove?.phones).toBe(1)
        expect(s.fig.groove?.ring).toBe(0)
        expect(s.fig.groove?.notes).toEqual([])
        expect(s.ev).toEqual({ drop: false, hop: false })
      }
    )
    const off = play(d, 2000, 2000 + STEP, () => ({ reduced: true, playing: false }))
    expect(off.fig.groove).toBeUndefined()
    expect(off.fig.pose).toEqual(base)
    expect(danceRate(d)).toBe(0)
  })
})

describe('danse', () => {
  test('groove : rebond entre les battements, penche alternée, yeux ^ ^', () => {
    const d = createDance()
    const song = beats('groove')
    play(d, 0, 2000, (t) => ({ frame: song(t) }))
    let lift = 0
    let left = 0
    let right = 0
    let ground = Infinity
    const s = play(
      d,
      2000,
      4000,
      (t) => ({ frame: song(t) }),
      (st) => {
        const up = Y - st.fig.pose.y
        lift = Math.max(lift, up)
        if (Math.abs(st.t % 500) < STEP) ground = Math.min(ground, up)
        left = Math.min(left, st.fig.pose.rot)
        right = Math.max(right, st.fig.pose.rot)
      }
    )
    expect(lift).toBeGreaterThan(0.12 * R)
    expect(lift).toBeLessThan(1.1 * (1 + G.accent) * G.groove.hop * R)
    expect(ground).toBeLessThan(0.3 * lift) // au sol sur le battement
    expect(left).toBeLessThan(-6)
    expect(right).toBeGreaterThan(6)
    expect(s.fig.pose.eyeArc).toBeGreaterThan(0.95)
    expect(s.fig.groove?.ring).toBeGreaterThan(0.95)
  })

  test('écrasé juste après le battement', () => {
    const d = createDance()
    const song = beats('groove')
    play(d, 0, 2000, (t) => ({ frame: song(t) }))
    let flat = 1
    play(
      d,
      2000,
      2100,
      (t) => ({ frame: song(t) }),
      (s) => {
        flat = Math.min(flat, s.fig.pose.sy)
      }
    )
    expect(flat).toBeLessThan(0.96)
  })

  test('fou : rebond plus haut et penche plus forte qu’en groove', () => {
    const measure = (mood: Mood): { lift: number; rot: number } => {
      const d = createDance()
      const song = beats(mood, 450)
      let lift = 0
      let rot = 0
      play(
        d,
        0,
        4000,
        (t) => ({ frame: song(t) }),
        (s) => {
          if (s.t < 2000) return
          lift = Math.max(lift, Y - s.fig.pose.y)
          rot = Math.max(rot, Math.abs(s.fig.pose.rot))
        }
      )
      return { lift, rot }
    }
    const groove = measure('groove')
    const wild = measure('wild')
    expect(wild.lift).toBeGreaterThan(0.22 * R)
    expect(wild.lift).toBeGreaterThan(groove.lift)
    expect(wild.rot).toBeGreaterThan(12)
    expect(wild.rot).toBeGreaterThan(groove.rot)
  })

  test('calme : balancement lent sans rebond, yeux fermés', () => {
    const d = createDance()
    const song = beats('calm', 800)
    let lift = 0
    let rot = 0
    const s = play(
      d,
      0,
      5000,
      (t) => ({ frame: song(t) }),
      (st) => {
        if (st.t < 2000) return
        lift = Math.max(lift, Y - st.fig.pose.y)
        rot = Math.max(rot, Math.abs(st.fig.pose.rot))
      }
    )
    expect(lift).toBeLessThan(0.02 * R)
    expect(rot).toBeGreaterThan(4)
    expect(s.fig.pose.eyeLine).toBeGreaterThan(0.9)
  })

  test('bulle ouverte : danse à 30 %, sans notes', () => {
    const d = createDance()
    const song = beats('groove')
    let lift = 0
    const s = play(
      d,
      0,
      4000,
      (t) => ({ quiet: true, frame: song(t) }),
      (st) => {
        if (st.t > 2000) lift = Math.max(lift, Y - st.fig.pose.y)
      }
    )
    expect(lift).toBeLessThan(1.1 * G.quiet * (1 + G.accent) * G.groove.hop * R)
    expect(lift).toBeGreaterThan(0.02 * R)
    expect(s.fig.groove?.notes).toEqual([])
  })

  test('silence : la danse retombe en douceur, casque gardé', () => {
    const d = createDance()
    const song = beats('wild')
    let prev = play(d, 0, 2000, (t) => ({ frame: song(t) })).fig.pose.y
    let jump = 0
    const s = play(
      d,
      2000,
      2800,
      (t) => ({ frame: song(t, { silent: true }) }),
      (st) => {
        jump = Math.max(jump, Math.abs(st.fig.pose.y - prev))
        prev = st.fig.pose.y
      }
    )
    expect(jump).toBeLessThan(0.12 * R) // jamais de saut d'image
    expect(Math.abs(s.fig.pose.y - Y)).toBeLessThan(0.02 * R)
    expect(Math.abs(s.fig.pose.rot)).toBeLessThan(1)
    expect(s.fig.groove?.phones).toBeCloseTo(1, 2)
  })

  test('drop : grand saut, vrille de 360°, gerbe de notes, event', () => {
    const d = createDance()
    const song = beats('groove')
    play(d, 0, 2000, (t) => ({ frame: song(t) }))
    let drops = 0
    let lift = 0
    let turn = 0
    let notes = 0
    expect(danceRate(d)).toBe(30) // casque posé, il danse
    const at = 2000
    const s = play(
      d,
      at,
      at + 900,
      (t) => ({ frame: song(t, { drop: t >= at }) }),
      (st) => {
        if (st.ev.drop) drops++
        if (st.ev.drop) expect(danceRate(d)).toBe(60) // vrille
        if (st.ev.drop) notes = st.fig.groove?.notes.length ?? 0
        lift = Math.max(lift, Y - st.fig.pose.y)
        turn = Math.max(turn, st.fig.pose.rot)
      }
    )
    expect(drops).toBe(1) // un seul drop, même si l'image le répète
    expect(notes).toBeGreaterThanOrEqual(G.dropNotes)
    expect(lift).toBeGreaterThan(0.7 * R)
    expect(turn).toBeGreaterThan(300)
    expect(Math.abs(s.fig.pose.rot)).toBeLessThan(20) // vrille finie
    expect(s.fig.pose.piv).toBe(1)
  })

  test('pas de drop bulle ouverte', () => {
    const d = createDance()
    const song = beats('groove')
    let drops = 0
    play(
      d,
      0,
      3000,
      (t) => ({ quiet: true, frame: song(t, { drop: t > 2000 }) }),
      (s) => {
        if (s.ev.drop) drops++
      }
    )
    expect(drops).toBe(0)
  })

  test('notes : émises sur battements forts, montent puis s’effacent', () => {
    const d = createDance()
    const weak = beats('groove', 500, 0.3)
    const s0 = play(d, 0, 2000, (t) => ({ frame: weak(t) }))
    expect(s0.fig.groove?.notes.length ?? 0).toBe(0)
    const strong = beats('groove', 500, 1)
    const ys: number[] = []
    play(
      d,
      2000,
      2600,
      (t) => ({ frame: strong(t) }),
      (s) => {
        const n = s.fig.groove?.notes[0]
        if (n) ys.push(n.y)
      }
    )
    expect(ys.length).toBeGreaterThan(0)
    expect(Math.min(...ys)).toBeLessThan((ys[0] ?? 0) - R)
    // Musique coupée : les notes finissent leur vol puis disparaissent.
    play(d, 2600, 4500, () => ({ playing: false, frame: null }))
    expect(danceRate(d)).toBe(0)
  })
})

describe('saut vers une fenêtre voisine', () => {
  test('au plus un toutes les 20 s, en fou, sur un battement fort', () => {
    const d = createDance(() => 0)
    const song = beats('wild', 450)
    const hops: number[] = []
    play(
      d,
      0,
      65_000,
      (t) => ({ frame: song(t) }),
      (s) => {
        if (s.ev.hop) hops.push(s.t)
      }
    )
    expect(hops.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < hops.length; i++)
      expect((hops[i] ?? 0) - (hops[i - 1] ?? 0)).toBeGreaterThanOrEqual(G.hopEveryMs)
  })

  test('jamais en groove ni sans hasard favorable', () => {
    const groove = createDance(() => 0)
    const unlucky = createDance(() => 0.99)
    const g = beats('groove')
    const w = beats('wild')
    let hops = 0
    play(
      groove,
      0,
      30_000,
      (t) => ({ frame: g(t) }),
      (s) => {
        if (s.ev.hop) hops++
      }
    )
    play(
      unlucky,
      0,
      30_000,
      (t) => ({ frame: w(t) }),
      (s) => {
        if (s.ev.hop) hops++
      }
    )
    expect(hops).toBe(0)
  })
})

describe('grooveBounds', () => {
  test('null sans groove', () => {
    expect(grooveBounds(makeFigure())).toBeNull()
  })

  test('englobe l’aura, le casque et les notes', () => {
    const d = createDance()
    const song = beats('wild')
    const s = play(d, 0, 2300, (t) => ({ frame: song(t) }))
    const g = s.fig.groove
    const b = grooveBounds(s.fig)
    expect(g && b).toBeTruthy()
    if (!g || !b) return
    expect(g.notes.length).toBeGreaterThan(0)
    const p = s.fig.pose
    const cx = p.x
    const cy = p.y - R * p.sy
    const aura = (G.auraRadius + G.barMin + G.barGain) * R
    expect(b.x1).toBeLessThanOrEqual(cx - aura)
    expect(b.x2).toBeGreaterThanOrEqual(cx + aura)
    expect(b.y1).toBeLessThanOrEqual(cy - aura)
    expect(b.y2).toBeGreaterThanOrEqual(cy + aura)
    for (const n of g.notes) {
      expect(b.x1).toBeLessThanOrEqual(n.x - n.size / 2)
      expect(b.x2).toBeGreaterThanOrEqual(n.x + n.size / 2)
      expect(b.y1).toBeLessThanOrEqual(n.y - n.size / 2)
      expect(b.y2).toBeGreaterThanOrEqual(n.y + n.size / 2)
    }
  })

  test('casque qui tombe encore : le haut est compté', () => {
    const d = createDance()
    const s = play(d, 0, STEP * 3, () => ({}))
    const b = grooveBounds(s.fig)
    expect(b).not.toBeNull()
    const cy = Y - R
    expect(b?.y1 ?? 0).toBeLessThan(cy - (1.2 + 0.5 * G.phonesDrop) * R)
  })
})

describe('chorégraphie (V7)', () => {
  test('groove : il enchaîne des figures différentes, bouge de côté et reste près de sa place', () => {
    let seed = 7
    const d = createDance(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
    const song = beats('groove')
    const seen = new Set<string>()
    let last = X
    let side = 0
    play(
      d,
      0,
      60_000,
      (t) => ({ frame: song(t) }),
      ({ fig }) => {
        seen.add(d.step)
        // Position du corps hors rotation autour du centre : jamais de saut d'image.
        expect(Math.abs(d.slide.x * R + X - last)).toBeLessThan(0.25 * R)
        last = d.slide.x * R + X
        side = Math.max(side, Math.abs(d.slide.x))
        expect(Math.abs(fig.pose.x - X)).toBeLessThan(2 * R)
      }
    )
    expect([...seen].sort()).toEqual(['bounce', 'nod', 'roll', 'shuffle'])
    expect(side).toBeGreaterThan(0.4)
  })

  test('battement manqué : il garde le tempo ; plus aucun battement : il s’arrête', () => {
    const d = createDance()
    const song = beats('groove')
    play(d, 0, 2000, (t) => ({ frame: song(t) }))
    let lift = 0
    const deaf = { frame: music({ count: 4 }) } // musique, mais plus aucun battement reconnu
    play(
      d,
      2100,
      4000,
      () => deaf,
      ({ fig }) => (lift = Math.max(lift, Y - fig.pose.y))
    )
    expect(lift).toBeGreaterThan(0.08 * R)
    play(d, 4000, 8000, () => deaf)
    const { fig } = play(d, 8000, 9000, () => deaf)
    expect(fig.pose.y).toBeCloseTo(Y, 1)
    expect(d.slide.x).toBeCloseTo(0, 2)
  })

  test('fou : tours sur lui-même complets, à 60 images/s', () => {
    const d = createDance(() => 0.4) // tire « spin »
    const song = beats('wild', 400)
    let spins = 0
    let turning = false
    play(
      d,
      0,
      12_000,
      (t) => ({ frame: song(t) }),
      () => {
        if (d.spin1 && !turning) spins++
        turning = d.spin1 !== null
        if (turning) expect(danceRate(d)).toBe(60)
      }
    )
    expect(spins).toBeGreaterThan(1)
  })
})
