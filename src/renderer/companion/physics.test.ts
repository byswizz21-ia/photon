import { describe, expect, test } from 'vitest'
import type { Platform } from '../../shared/api'
import {
  anchorStep,
  bounceSpeed,
  fallStep,
  flightDuration,
  flightEase,
  flightPoint,
  gestureVelocity,
  impactSquash,
  jumpPoint,
  planJump,
  type Motion
} from './physics'
import { TUNING } from './tuning'

const DT = 1 / 60

const plat = (id: string, x1: number, x2: number, y: number): Platform => ({
  id,
  win: id,
  x1,
  x2,
  y,
  left: x1,
  screen: 1
})

// Laisse tomber jusqu'au premier contact (ou maxS secondes).
function dropUntilLanding(m: Motion, platforms: Platform[], maxS = 5): Platform | null {
  for (let t = 0; t < maxS; t += DT) {
    const hit = fallStep(m, DT, platforms)
    if (hit) return hit.platform
  }
  return null
}

describe('chute', () => {
  test('atterrit sur la plus haute plateforme sous lui', () => {
    const platforms = [
      plat('bas', 0, 800, 900),
      plat('haut', 100, 400, 500),
      plat('côté', 600, 800, 300)
    ]
    const m: Motion = { x: 200, y: 100, vx: 0, vy: 0 }
    expect(dropUntilLanding(m, platforms)?.id).toBe('haut')
    expect(m.y).toBe(500)
  })

  test('ignore une plateforme qui ne passe pas sous lui', () => {
    const platforms = [plat('bas', 0, 800, 900), plat('haut', 100, 400, 500)]
    const m: Motion = { x: 600, y: 100, vx: 0, vy: 0 }
    expect(dropUntilLanding(m, platforms)?.id).toBe('bas')
  })

  test('traverse une plateforme par le bas sans s’y arrêter', () => {
    const platforms = [plat('A', 0, 800, 500)]
    const m: Motion = { x: 300, y: 700, vx: 0, vy: -1500 }
    let highest = m.y
    let landed: Platform | null = null
    for (let t = 0; t < 3 && !landed; t += DT) {
      const hit = fallStep(m, DT, platforms)
      highest = Math.min(highest, m.y)
      if (hit) landed = hit.platform
    }
    expect(highest).toBeLessThan(500) // il est passé au-dessus
    expect(landed?.id).toBe('A') // puis il retombe dessus, par le haut
  })

  test('rebond amorti qui s’arrête', () => {
    const platforms = [plat('sol', 0, 2000, 800)]
    const m: Motion = { x: 300, y: 300, vx: 0, vy: 0 }
    let bounces = 0
    let rested = false
    for (let t = 0; t < 10 && !rested; t += DT) {
      const hit = fallStep(m, DT, platforms)
      if (!hit) continue
      const v = bounceSpeed(hit.speed, false)
      expect(impactSquash(hit.speed)).toBeLessThanOrEqual(TUNING.fall.impactMax)
      if (v < 0) {
        expect(-v).toBeCloseTo(hit.speed * TUNING.fall.bounce)
        m.vy = v
        bounces++
      } else rested = true
    }
    expect(rested).toBe(true)
    expect(bounces).toBeGreaterThan(0)
    expect(bounces).toBeLessThan(5)
    expect(m.y).toBe(800)
  })

  test('pas de rebond en mouvement réduit', () => {
    expect(bounceSpeed(2000, true)).toBe(0)
  })
})

describe('saut et vol', () => {
  const targets = [
    { x: 600, y: 500 },
    { x: 300, y: 390 },
    { x: -200, y: 700 },
    { x: 100, y: 520 }
  ]

  test('l’arc du saut ne monte jamais de plus de 160 px', () => {
    const from = { x: 0, y: 500 }
    for (const to of targets) {
      const plan = planJump(from, to)
      expect(plan).not.toBeNull()
      if (!plan) continue
      let top = from.y
      for (let t = 0; t <= plan.duration; t += DT / 4)
        top = Math.min(top, jumpPoint(plan, from, to, t).y)
      expect(from.y - top).toBeLessThanOrEqual(TUNING.jump.maxHeight + 1e-6)
      const end = jumpPoint(plan, from, to, plan.duration)
      expect(end.x).toBeCloseTo(to.x)
      expect(end.y).toBeCloseTo(to.y)
    }
  })

  test('cible trop haute : pas de saut', () => {
    expect(planJump({ x: 0, y: 500 }, { x: 100, y: 300 })).toBeNull()
  })

  test('le saut suit une cible qui bouge', () => {
    const from = { x: 0, y: 500 }
    const plan = planJump(from, { x: 200, y: 500 })
    if (!plan) throw new Error('saut attendu')
    const end = jumpPoint(plan, from, { x: 260, y: 480 }, plan.duration)
    expect(end.x).toBeCloseTo(260)
    expect(end.y).toBeCloseTo(480)
  })

  test('vol à environ 900 px/s, pic raisonnable', () => {
    const from = { x: 0, y: 900 }
    const to = { x: 1400, y: 200 }
    const duration = flightDuration(from, to)
    const n = 2000
    let length = 0
    let peak = 0
    let prev = flightPoint(from, to, 0)
    for (let i = 1; i <= n; i++) {
      const q = flightPoint(from, to, flightEase(i / n))
      const d = Math.hypot(q.x - prev.x, q.y - prev.y)
      length += d
      peak = Math.max(peak, d / (duration / n))
      prev = q
    }
    expect(length / duration).toBeCloseTo(TUNING.flight.speed, -1)
    expect(peak).toBeLessThan(TUNING.flight.speed * 1.65)
  })

  test('le vol part du départ et arrive sur la cible', () => {
    const from = { x: 100, y: 800 }
    const to = { x: 1300, y: 200 }
    expect(flightPoint(from, to, 0)).toEqual(from)
    const end = flightPoint(from, to, 1)
    expect(end.x).toBeCloseTo(to.x)
    expect(end.y).toBeCloseTo(to.y)
  })
})

describe('accrochage et lancer', () => {
  test('le ressort d’accrochage converge vers sa place', () => {
    const s = { x: 100, v: 0 }
    let overshoot = 0
    for (let t = 0; t < 3; t += DT) {
      anchorStep(s, 200, DT, false)
      overshoot = Math.max(overshoot, s.x - 200)
    }
    expect(overshoot).toBeGreaterThan(0) // il dépasse et vacille
    expect(Math.abs(s.x - 200)).toBeLessThan(0.5)
    expect(Math.abs(s.v)).toBeLessThan(5)
  })

  test('en mouvement réduit, il est exactement à sa place', () => {
    const s = { x: 100, v: 0 }
    anchorStep(s, 200, DT, true)
    expect(s.x).toBe(200)
  })

  test('vitesse du geste sur les dernières 80 ms', () => {
    const samples = [
      { x: 0, y: 0, t: 0 },
      { x: 0, y: 0, t: 900 },
      { x: 20, y: -10, t: 940 },
      { x: 40, y: -20, t: 980 }
    ]
    const v = gestureVelocity(samples, 980)
    expect(v.vx).toBeCloseTo(500)
    expect(v.vy).toBeCloseTo(-250)
    // Curseur arrêté depuis longtemps : plus de vitesse
    expect(gestureVelocity(samples, 2000)).toEqual({ vx: 0, vy: 0 })
  })

  test('lancer borné', () => {
    const v = gestureVelocity(
      [
        { x: 0, y: 0, t: 0 },
        { x: 5000, y: 0, t: 50 }
      ],
      50
    )
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(TUNING.grab.throwMax)
  })
})
