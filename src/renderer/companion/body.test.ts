import { expect, test } from 'vitest'
import type { CompanionWorld } from '../../shared/companion'
import { fgTarget, go, landing, newBody, step } from './body'

const R = 20
const world = (fg = 1, x = 100): CompanionWorld => ({
  width: 1920,
  height: 1080,
  floor: 1040,
  fg,
  hidden: false,
  platforms: [
    { id: 1, x0: x, x1: x + 400, y: 500, left: x },
    { id: 2, x0: 1200, x1: 1600, y: 300, left: 1200 }
  ]
})

const run = (b: ReturnType<typeof newBody>, wd: CompanionWorld, seconds: number): string[] => {
  const events: string[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    const e = step(b, wd, 1 / 60, R, false, [0, 0])
    if (e) events.push(e)
  }
  return events
}

test('tombe sur la fenêtre en dessous et s’y accroche', () => {
  const b = newBody(300, 100)
  run(b, world(), 2)
  expect(b.mode).toBe('rest')
  expect(b.y).toBe(500)
  expect(b.anchor).toEqual({ id: 1, dx: expect.closeTo(200, 0) })
})

test('suit sa fenêtre quand elle bouge', () => {
  const b = newBody(300, 100)
  run(b, world(), 2)
  run(b, world(1, 300), 2) // la fenêtre glisse de 200 px
  expect(b.x).toBeCloseTo(500, 0)
})

test('saute vers la fenêtre active, vole au-delà de 600 px', () => {
  const b = newBody(300, 100)
  run(b, world(), 2)
  const to = fgTarget(world(2), b.x, R)
  expect(to?.id).toBe(2)
  go(b, world(2), to!, R, false)
  expect(b.mode).toBe('fly')
  run(b, world(2), 2)
  expect(b.mode).toBe('rest')
  expect(b.anchor?.id).toBe(2)
  expect(b.y).toBe(300)
})

test('fenêtre fermée sous lui : il tombe jusqu’au sol', () => {
  const b = newBody(300, 100)
  run(b, world(), 2)
  const gone = { ...world(), platforms: [] }
  const events = run(b, gone, 2)
  expect(events[0]).toBe('lost')
  expect(b.y).toBe(1040)
  expect(b.anchor).toBeNull()
})

test('surface traversée en tombant', () => {
  expect(landing(world(), 300, 400, 520)?.y).toBe(500)
  expect(landing(world(), 900, 400, 520)).toBeNull()
  expect(landing(world(), 900, 1000, 1100)).toEqual({ platform: null, y: 1040 })
})
