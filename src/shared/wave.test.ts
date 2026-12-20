import { expect, test } from 'vitest'
import { defaultIsland, parseSettings } from './model'
import {
  WAVE_MAX_LEVELS,
  WAVE_REST,
  fakeLevel,
  parseLevels,
  spectrum,
  stepWave,
  waveDepth,
  wavePaths,
  type WaveState
} from './wave'

const run = (levels: number[], playing = true, from: WaveState = WAVE_REST): WaveState =>
  levels.reduce((s, level) => stepWave(s, level, playing, 1 / 60), from)

test('lissage : gonfle avec le son, bombe sur un coup, retombe au silence', () => {
  const steady = run(Array(120).fill(0.25)) // 2 s de niveau constant
  expect(steady.beat).toBeGreaterThan(0.45)
  expect(steady.beat).toBeLessThan(0.7) // ≈ 1,1 × √0,25, sans coup
  const kick = run([1, 1, 1], true, steady)
  expect(kick.beat).toBeGreaterThan(1.5) // coup : bien plus haut
  expect(kick.beat).toBeLessThanOrEqual(2)
  expect(kick.phase - steady.phase).toBeGreaterThan(3 * (1.6 / 60)) // vagues plus rapides
  expect(run(Array(60).fill(0.8), false, kick).beat).toBeLessThan(0.001) // pause : repos
  expect(stepWave(WAVE_REST, 0.5, true, 10).beat).toBeLessThan(2) // dt borné
  expect(stepWave(WAVE_REST, NaN, true, 1 / 60).beat).toBe(0)
})

test('forme : symétrique, plus creusée au centre, rien aux bouts', () => {
  for (const phase of [0, 1.3, 7]) {
    expect(waveDepth(-50, 150, phase)).toBeCloseTo(waveDepth(50, 150, phase))
    expect(waveDepth(0, 150, phase)).toBeGreaterThanOrEqual(0)
    expect(waveDepth(0, 150, phase)).toBeLessThanOrEqual(1)
  }
  const box = { width: 200, height: 30, radius: 999, squareTop: false, inset: 0 }
  const rest = wavePaths(box, 0, 0)
  const ys = (d: string): number[] =>
    [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]))
  expect(Math.max(...ys(rest.edge))).toBe(30) // repos : bord bas droit
  const moving = wavePaths(box, 10, 0.4)
  const edge = ys(moving.edge)
  expect(Math.max(...edge)).toBeGreaterThan(30)
  expect(Math.max(...edge)).toBeLessThanOrEqual(40)
  expect(edge[0]).toBe(30) // jonction avec les arrondis
  expect(edge.at(-1)).toBe(30)
  expect(moving.fill.endsWith('Z')).toBe(true)
  expect(moving.outline).toBe(moving.fill) // pilule : contour complet
  const notch = wavePaths({ ...box, radius: 12, squareTop: true }, 10, 0.4)
  expect(notch.outline.endsWith('Z')).toBe(false) // encoche : pas de bord en haut
  expect(notch.fill).toMatch(/^M 200 0 L 200 18 /)
})

test('barre large ou collée en bas : plusieurs bosses, onde retournée vers le haut', () => {
  const ys = (d: string): number[] =>
    [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]))
  // Barre de 1900 px : 5 bosses (centres 0, ±380, ±760), chacune à son temps, symétriques.
  const center = waveDepth(0, 950, 0)
  expect(center).toBeGreaterThan(0.3)
  expect(waveDepth(380, 950, 0)).not.toBeCloseTo(center)
  expect(waveDepth(380, 950, 0)).toBeCloseTo(waveDepth(-380, 950, 0))
  expect(waveDepth(-760, 950, 0)).not.toBeCloseTo(waveDepth(-380, 950, 0))
  // Entre deux bosses : 0, sans cran d'une bosse à l'autre.
  for (const phase of [0, 0.7, 2]) {
    expect(waveDepth(189.9, 950, phase)).toBeCloseTo(0, 2)
    expect(waveDepth(190.1, 950, phase)).toBeCloseTo(0, 2)
  }
  for (const x of [-700, -123, 455]) expect(waveDepth(x, 950, 2)).toBeCloseTo(waveDepth(-x, 950, 2))
  // Collée en bas : boîte de 64 px avec 60 px au-dessus ; le bord haut (60) monte, le bas (124) reste.
  const box = { width: 1900, height: 64, radius: 32, squareTop: false, inset: 0, room: 60 }
  const up = wavePaths({ ...box, edge: 'bottom' }, 40, 0.4)
  const edge = ys(up.edge)
  expect(Math.min(...edge)).toBeLessThan(60)
  expect(Math.min(...edge)).toBeGreaterThanOrEqual(20)
  expect(Math.max(...edge)).toBe(60)
  expect(up.fill).toMatch(/^M 32 124 /) // haut de l'ancien tracé, désormais contre l'écran
  // Miroir exact du tracé collé en haut.
  const down = ys(wavePaths({ ...box, edge: 'top' }, 40, 0.4).edge)
  down.forEach((y, k) => expect(edge[k]).toBeCloseTo(60 + 64 - y, 1))
  const notch = wavePaths({ ...box, edge: 'bottom', squareTop: true }, 40, 0.4)
  expect(notch.fill).toMatch(/^M 1900 124 L 1900 92 /) // côté plat en bas, contre l'écran
})

test('faux signal : ~120 BPM, borné', () => {
  expect(fakeLevel(0)).toBeGreaterThan(fakeLevel(0.2)) // coup sur le temps
  expect(fakeLevel(0.5)).toBeCloseTo(fakeLevel(1), 1)
  for (let t = 0; t < 10; t += 0.013) {
    expect(fakeLevel(t)).toBeGreaterThanOrEqual(0)
    expect(fakeLevel(t)).toBeLessThanOrEqual(1)
  }
})

test('niveaux de l’outil natif : nombres bornés seulement', () => {
  expect(parseLevels('[0.1,0.5]')).toEqual([0.1, 0.5])
  expect(parseLevels('[2,-1,"x",null]')).toEqual([1, 0])
  expect(parseLevels(null)).toEqual([])
  expect(parseLevels('{"error":"x"}')).toEqual([])
  expect(parseLevels('pas du json')).toEqual([])
  expect(parseLevels(JSON.stringify(Array(500).fill(0.2)))).toHaveLength(WAVE_MAX_LEVELS)
})

test('réglage de l’onde : active par défaut, force bornée, ancien profil accepté', () => {
  expect(defaultIsland().wave).toEqual({ enabled: true, strength: 1.5 })
  const island = (wave: unknown) => parseSettings({ island: { wave } }).island.wave
  expect(island(undefined)).toEqual({ enabled: true, strength: 1.5 })
  // Profil enregistré avec l'ancien défaut (1) : il le garde.
  expect(island({ enabled: true, strength: 1 })).toEqual({ enabled: true, strength: 1 })
  expect(island({ enabled: false, strength: 1.5 })).toEqual({ enabled: false, strength: 1.5 })
  expect(island({ enabled: 'non', strength: 9 })).toEqual({ enabled: true, strength: 2 })
  expect(island({ strength: -3 }).strength).toBe(0)
  expect(island('n’importe quoi')).toEqual({ enabled: true, strength: 1.5 })
})

test('spectre du dock : borné, plat au repos, centre gonflé par les coups', () => {
  for (const d of [0, 0.3, 0.7, 1])
    for (const t of [0, 1.7, 40]) {
      expect(spectrum(d, t, WAVE_REST)).toBeCloseTo(0.07, 5)
      const v = spectrum(d, t, { avg: 1, beat: 2, phase: 0 })
      expect(v).toBeGreaterThanOrEqual(0.07)
      expect(v).toBeLessThanOrEqual(0.97)
    }
  const beat = { avg: 0.3, beat: 1.4, phase: 0 }
  expect(spectrum(0, 0, beat)).toBeGreaterThan(spectrum(1, 0, beat))
})
