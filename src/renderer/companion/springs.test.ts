import { describe, expect, test } from 'vitest'
import { bez3, bezier, EASES, type Key, sampleTrack, springF, stepSpring } from './springs'

describe('bezier', () => {
  test('vaut 0 et 1 aux bornes', () => {
    const f = bezier(0.2, 0.8, 0.2, 1)
    expect(f(0)).toBe(0)
    expect(f(1)).toBe(1)
    expect(f(-1)).toBe(0)
    expect(f(2)).toBe(1)
  })

  test('linéaire si les points sont sur la diagonale', () => {
    const f = bezier(0.25, 0.25, 0.75, 0.75)
    expect(f(0.5)).toBeCloseTo(0.5, 3)
  })

  test('« out » est déjà avancée à mi-parcours', () => {
    expect(EASES.out.f(0.5, 100)).toBeGreaterThan(0.8)
  })
})

describe('springF', () => {
  test('part de 0 et tend vers 1', () => {
    for (const [k, c] of [
      [400, 22],
      [180, 12],
      [120, 22]
    ] as const) {
      const f = springF(k, c)
      expect(f(0)).toBeCloseTo(0, 6)
      expect(f(3)).toBeCloseTo(1, 3)
    }
  })

  test('le ressort sous-amorti dépasse 1', () => {
    const f = springF(180, 12)
    let max = 0
    for (let t = 0; t < 1; t += 0.005) max = Math.max(max, f(t))
    expect(max).toBeGreaterThan(1.1)
  })

  test('les courbes à ressort valent 1 à la fin du segment', () => {
    expect(EASES.spring.f(1, 450)).toBe(1)
    expect(EASES.soft.f(1, 100)).toBe(1)
  })
})

describe('sampleTrack', () => {
  const keys: Key[] = [
    [100, 0],
    [300, 10, 'lin'],
    [500, 4, 'out']
  ]

  test('tient la première valeur avant la première clé', () => {
    expect(sampleTrack(keys, 0)).toBe(0)
    expect(sampleTrack(keys, 100)).toBe(0)
  })

  test('tient la dernière valeur après la dernière clé', () => {
    expect(sampleTrack(keys, 500)).toBe(4)
    expect(sampleTrack(keys, 9999)).toBe(4)
  })

  test('interpole au milieu selon la courbe', () => {
    expect(sampleTrack(keys, 200)).toBeCloseTo(5, 6)
    const mid = sampleTrack(keys, 400)
    expect(mid).toBeLessThan(7)
    expect(mid).toBeGreaterThan(4)
  })

  test('« step » change d’un coup à la clé', () => {
    const s: Key[] = [
      [0, 0],
      [100, 1, 'step']
    ]
    expect(sampleTrack(s, 99)).toBe(0)
    expect(sampleTrack(s, 100)).toBe(1)
  })

  test('piste vide : 0', () => {
    expect(sampleTrack([], 10)).toBe(0)
  })
})

describe('bez3', () => {
  test('part de l’origine et arrive sur p3', () => {
    const p1 = { x: 27, y: -130 }
    const p2 = { x: 202, y: -188 }
    const p3 = { x: 270, y: -130 }
    const start = bez3(p1, p2, p3, 0)
    expect(start.x).toBeCloseTo(0, 9)
    expect(start.y).toBeCloseTo(0, 9)
    const end = bez3(p1, p2, p3, 1)
    expect(end.x).toBeCloseTo(270, 9)
    expect(end.y).toBeCloseTo(-130, 9)
  })
})

describe('stepSpring', () => {
  test('converge sans exploser avec dt = 0,05', () => {
    for (const [k, c] of [
      [400, 22],
      [180, 12],
      [260, 18],
      [5000, 40]
    ] as const) {
      const s = { x: 0, v: 0 }
      let max = 0
      for (let i = 0; i < 100; i++) {
        stepSpring(s, 100, k, c, 0.05)
        max = Math.max(max, Math.abs(s.x))
      }
      expect(max).toBeLessThan(200)
      expect(s.x).toBeCloseTo(100, 1)
      expect(Math.abs(s.v)).toBeLessThan(0.5)
    }
  })

  test('dt nul ou négatif : rien ne bouge', () => {
    const s = { x: 3, v: 2 }
    stepSpring(s, 10, 400, 22, 0)
    stepSpring(s, 10, 400, 22, -1)
    expect(s).toEqual({ x: 3, v: 2 })
  })
})
