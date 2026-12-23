import { describe, expect, test } from 'vitest'
import {
  analyse,
  createGroove,
  GROOVE_BANDS,
  type GrooveFrame,
  type GrooveState,
  MAX_DB,
  MIN_DB,
  QUIET_FRAME
} from './groove'

const RATE = 48000
const BINS = 1024 // fftSize 2048
const HZ = RATE / (2 * BINS)
const FRAME = 1000 / 30 // cadence de la danse (dance.ts › danceRate)

// Morceau synthétique : un coup de grosse caisse par temps sur un fond qui descend vers les aigus.
interface Song {
  bpm: number
  kick: number // dB du coup dans les basses
  floor: number // dB du fond à 100 Hz
  tilt?: number // dB perdus par octave au-dessus de 100 Hz
  gain?: number // dB ajoutés partout (volume)
  skip?: (beat: number) => boolean // temps sans coup
}

const LOUD: Song = { bpm: 120, kick: -20, floor: -42, tilt: 3 }

// Bruit pseudo-aléatoire reproductible (± 1 dB).
function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

const toByte = (db: number): number =>
  Math.round(Math.min(255, Math.max(0, ((db - MIN_DB) / (MAX_DB - MIN_DB)) * 255)))

function spectrum(song: Song, t: number): Uint8Array {
  const out = new Uint8Array(BINS)
  const period = 60000 / song.bpm
  const beat = Math.floor(t / period)
  const env = song.skip?.(beat) ? 0 : Math.exp(-(t - beat * period) / 90)
  for (let k = 0; k < BINS; k++) {
    const f = k * HZ
    let p = Math.pow(10, (song.floor - (song.tilt ?? 6) * Math.log2(Math.max(f, 40) / 100)) / 10)
    if (f >= 35 && f <= 150) p += Math.pow(10, song.kick / 10) * env
    out[k] = toByte(10 * Math.log10(p) + (song.gain ?? 0) + noise(k * 7.1 + t))
  }
  return out
}

const silence = (): Uint8Array => new Uint8Array(BINS)

interface Sample {
  t: number
  f: GrooveFrame
}

// Joue un morceau image par image de from à to (ms).
function play(s: GrooveState, song: Song | null, from: number, to: number): Sample[] {
  const out: Sample[] = []
  for (let t = from; t < to; t += FRAME) {
    out.push({ t, f: analyse(s, song ? spectrum(song, t) : silence(), RATE, t) })
  }
  return out
}

const beatTimes = (samples: Sample[]): number[] => samples.filter((x) => x.f.beat).map((x) => x.t)
const last = (samples: Sample[]): GrooveFrame => {
  const x = samples[samples.length - 1]
  if (!x) throw new Error('aucune image')
  return x.f
}

describe('battements et tempo', () => {
  test('120 bpm : un battement toutes les ≈ 500 ms, beatMs ≈ 500', () => {
    const s = createGroove()
    play(s, LOUD, 0, 3000)
    const samples = play(s, LOUD, 3000, 9000)
    const times = beatTimes(samples)
    expect(times.length).toBeGreaterThanOrEqual(11)
    expect(times.length).toBeLessThanOrEqual(13)
    for (let i = 1; i < times.length; i++) {
      expect(Math.abs((times[i] ?? 0) - (times[i - 1] ?? 0) - 500)).toBeLessThan(2 * FRAME)
    }
    expect(Math.abs(last(samples).beatMs - 500)).toBeLessThan(15)
  })

  test('phase repart de 0 au battement, count alterne la parité', () => {
    const s = createGroove()
    play(s, LOUD, 0, 3000)
    const samples = play(s, LOUD, 3000, 6000)
    const beats = samples.filter((x) => x.f.beat)
    for (const b of beats) expect(b.f.phase).toBe(0)
    const mid = samples.find((x) => x.t > (beats[0]?.t ?? 0) + 240)
    expect(mid?.f.phase).toBeGreaterThan(0.4)
    expect(mid?.f.phase).toBeLessThan(0.6)
    const counts = beats.map((b) => b.f.count)
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBe((counts[i - 1] ?? 0) + 1)
    for (const x of samples) {
      expect(x.f.strength).toBeGreaterThanOrEqual(0)
      expect(x.f.strength).toBeLessThanOrEqual(1)
      expect(x.f.phase).toBeGreaterThanOrEqual(0)
      expect(x.f.phase).toBeLessThanOrEqual(1)
    }
  })

  test('un temps sur quatre sans coup ne fausse pas le tempo (150 bpm)', () => {
    const s = createGroove()
    const song: Song = { ...LOUD, bpm: 150, skip: (b) => b % 4 === 3 }
    const samples = play(s, song, 0, 12000)
    expect(Math.abs(last(samples).beatMs - 400)).toBeLessThan(15)
  })

  test('tempo hors bornes ramené dans 300..1000 ms', () => {
    const slow = createGroove()
    expect(last(play(slow, { ...LOUD, bpm: 50 }, 0, 15000)).beatMs).toBeLessThanOrEqual(1000)
    const fast = createGroove()
    expect(last(play(fast, { ...LOUD, bpm: 200 }, 0, 8000)).beatMs).toBeGreaterThanOrEqual(300)
  })

  test('jamais deux battements à moins de 280 ms', () => {
    const s = createGroove()
    const times = beatTimes(play(s, { ...LOUD, bpm: 240 }, 0, 6000))
    for (let i = 1; i < times.length; i++) {
      expect((times[i] ?? 0) - (times[i - 1] ?? 0)).toBeGreaterThanOrEqual(280)
    }
  })

  test('un fond sans coup ne bat pas', () => {
    const s = createGroove()
    const samples = play(s, { ...LOUD, kick: -90 }, 0, 6000)
    expect(beatTimes(samples).slice(1)).toEqual([])
  })
})

describe('silence', () => {
  test('silent seulement après 1,5 s de presque rien', () => {
    const s = createGroove()
    play(s, LOUD, 0, 3000)
    const samples = play(s, null, 3000, 6000)
    expect(samples.find((x) => x.t < 4400)?.f.silent).toBe(false)
    expect(samples.filter((x) => x.t >= 4520).every((x) => x.f.silent)).toBe(true)
    const end = last(samples)
    expect(end.level).toBeLessThan(0.05)
    expect(Math.max(...end.bands)).toBeLessThan(0.05)
  })

  test('QUIET_FRAME : silence, tout à 0, beatMs 500', () => {
    expect(QUIET_FRAME.silent).toBe(true)
    expect(QUIET_FRAME.beatMs).toBe(500)
    expect(QUIET_FRAME.bands).toHaveLength(GROOVE_BANDS)
    expect(QUIET_FRAME.bands.every((v) => v === 0)).toBe(true)
    expect([QUIET_FRAME.level, QUIET_FRAME.bass, QUIET_FRAME.strength]).toEqual([0, 0, 0])
    expect(QUIET_FRAME.beat || QUIET_FRAME.drop).toBe(false)
  })
})

describe('gain automatique', () => {
  test('le même signal à volume × 0,3 donne des niveaux proches', () => {
    const loud = createGroove()
    const soft = createGroove()
    const a = play(loud, LOUD, 0, 8000)
    const b = play(soft, { ...LOUD, gain: 20 * Math.log10(0.3) }, 0, 8000)
    for (let i = 0; i < a.length; i++) {
      const x = a[i]?.f
      const y = b[i]?.f
      if (!x || !y || (a[i]?.t ?? 0) < 3000) continue
      expect(Math.abs(x.level - y.level)).toBeLessThan(0.04)
      expect(Math.abs(x.bass - y.bass)).toBeLessThan(0.04)
      for (let k = 0; k < GROOVE_BANDS; k++) {
        expect(Math.abs((x.bands[k] ?? 0) - (y.bands[k] ?? 0))).toBeLessThan(0.06)
      }
    }
    expect(beatTimes(b).length).toBe(beatTimes(a).length)
  })

  test('un souffle très faible reste faible (plancher anti-bruit)', () => {
    const hiss: Song = { ...LOUD, kick: -90, floor: -72, tilt: 0 }
    const faint = last(play(createGroove(), hiss, 0, 5000))
    const full = last(play(createGroove(), { ...hiss, gain: 40 }, 0, 5000))
    expect(full.level).toBeGreaterThan(0.9)
    expect(faint.level).toBeLessThan(full.level - 0.3)
    expect(faint.silent).toBe(false)
  })
})

describe('bandes', () => {
  test('graves → aigus, montée rapide et descente lente', () => {
    const s = createGroove()
    // Seulement des aigus : les dernières bandes dominent
    const bright = (): Uint8Array => {
      const out = new Uint8Array(BINS)
      for (let k = 0; k < BINS; k++) out[k] = k * HZ > 3000 ? toByte(-30) : 0
      return out
    }
    let f = analyse(s, bright(), RATE, 0)
    for (let t = FRAME; t < 100; t += FRAME) f = analyse(s, bright(), RATE, t)
    expect(f.bands).toHaveLength(GROOVE_BANDS)
    expect(f.bands[GROOVE_BANDS - 1]).toBeGreaterThan(0.9)
    expect(f.bands[0]).toBeLessThan(0.1)
    // Coupure : après 100 ms il en reste encore beaucoup
    let g = f
    for (let t = 100 + FRAME; t < 200; t += FRAME) g = analyse(s, silence(), RATE, t)
    expect(g.bands[GROOVE_BANDS - 1]).toBeGreaterThan(0.5)
  })

  test('marche aussi en 44,1 kHz et fftSize 4096, à cadence irrégulière', () => {
    const s = createGroove()
    const freq = new Uint8Array(2048).fill(toByte(-40))
    let f = QUIET_FRAME
    for (let t = 0, i = 0; t < 2000; t += i++ % 2 ? 10 : 40) f = analyse(s, freq, 44100, t)
    expect(f.bands.every((v) => Number.isFinite(v) && v > 0.5)).toBe(true)
  })
})

describe('drop', () => {
  const calm: Song = { ...LOUD, kick: -50, floor: -66 }

  test('montée brutale après un passage calme : un drop, pas deux en 10 s', () => {
    const s = createGroove()
    expect(play(s, calm, 0, 12000).some((x) => x.f.drop)).toBe(false)
    const first = play(s, LOUD, 12000, 15000)
    const drops = first.filter((x) => x.f.drop)
    expect(drops).toHaveLength(1)
    expect(drops[0]?.t).toBeLessThan(13500)
    expect(drops[0]?.f.beat).toBe(true)
    // Nouveau contraste 6 s plus tard : trop tôt
    const again = [...play(s, calm, 15000, 19000), ...play(s, LOUD, 19000, 21500)]
    expect(again.some((x) => x.f.drop)).toBe(false)
    // Après 10 s, de nouveau permis
    const later = [...play(s, calm, 21500, 27000), ...play(s, LOUD, 27000, 29000)]
    expect(later.filter((x) => x.f.drop)).toHaveLength(1)
  })

  test('un volume constant ne fait pas de drop', () => {
    const s = createGroove()
    expect(play(s, LOUD, 0, 30000).some((x) => x.f.drop)).toBe(false)
  })

  test('reprise après une pause : pas de drop', () => {
    const s = createGroove()
    play(s, LOUD, 0, 6000)
    play(s, null, 6000, 9000)
    expect(play(s, LOUD, 9000, 13000).some((x) => x.f.drop)).toBe(false)
  })
})

describe('humeur', () => {
  const WILD: Song = { bpm: 140, kick: -18, floor: -34, tilt: 2 }

  test('lent : calme ; rapide et fort : fou ; entre les deux : groove', () => {
    expect(last(play(createGroove(), { ...LOUD, bpm: 80 }, 0, 12000)).mood).toBe('calm')
    expect(last(play(createGroove(), WILD, 0, 12000)).mood).toBe('wild')
    expect(last(play(createGroove(), { ...LOUD, bpm: 110 }, 0, 12000)).mood).toBe('groove')
  })

  test('rapide mais sans coups : calme', () => {
    expect(last(play(createGroove(), { ...WILD, kick: -90 }, 0, 12000)).mood).toBe('calm')
  })

  test('change au plus toutes les 4 s', () => {
    const s = createGroove()
    const samples: Sample[] = []
    let t = 0
    for (const [song, ms] of [
      [WILD, 9000],
      [{ ...LOUD, bpm: 80 }, 2500],
      [WILD, 2500],
      [{ ...LOUD, bpm: 80 }, 9000]
    ] as const) {
      samples.push(...play(s, song, t, t + ms))
      t += ms
    }
    const changes: number[] = []
    for (let i = 1; i < samples.length; i++) {
      if (samples[i]?.f.mood !== samples[i - 1]?.f.mood) changes.push(samples[i]?.t ?? 0)
    }
    expect(changes.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < changes.length; i++) {
      expect((changes[i] ?? 0) - (changes[i - 1] ?? 0)).toBeGreaterThanOrEqual(4000)
    }
    expect(last(samples).mood).toBe('calm')
  })
})
