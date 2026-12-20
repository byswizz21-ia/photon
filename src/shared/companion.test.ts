import { expect, test } from 'vitest'
import { buildWorld, parseCompanion, parseWindowList, type RawWin } from './companion'

const w = (h: number, l: number, t: number, r: number, b: number, max = false): RawWin => ({
  h,
  l,
  t,
  r,
  b,
  max
})

test('réglages : activé par défaut, taille bornée', () => {
  expect(parseCompanion(undefined)).toEqual({ enabled: true, size: 'm' })
  expect(parseCompanion({ enabled: false, size: 'l' })).toEqual({ enabled: false, size: 'l' })
  expect(parseCompanion({ size: 'xl' }).size).toBe('m')
})

test('liste des fenêtres : garde les fenêtres bien formées', () => {
  const raw = JSON.stringify({
    fg: 7,
    wins: [w(7, 0, 100, 500, 400), { h: 'x' }, w(8, 10, 10, 5, 20)]
  })
  expect(parseWindowList(raw)).toEqual({ fg: 7, wins: [w(7, 0, 100, 500, 400)] })
  expect(parseWindowList('oups')).toBeNull()
  expect(parseWindowList(null)).toBeNull()
})

test('monde : le bord couvert par une fenêtre plus haute est retiré', () => {
  // 1 devant 2 : 1 couvre le milieu du bord de 2.
  const list = { fg: 2, wins: [w(1, 300, 50, 500, 600), w(2, 100, 200, 900, 700)] }
  const world = buildWorld(list, 1920, 1080, 1040, 80)
  expect(world.platforms).toEqual([
    { id: 1, x0: 300, x1: 500, y: 50, left: 300 },
    { id: 2, x0: 100, x1: 300, y: 200, left: 100 },
    { id: 2, x0: 500, x1: 900, y: 200, left: 100 }
  ])
  expect(world.hidden).toBe(false)
})

test('monde : ni fenêtre agrandie, ni bord trop court, ni bord hors écran ; plein écran repéré', () => {
  const list = {
    fg: 1,
    wins: [
      w(1, 0, 0, 1920, 1040, true), // agrandie
      w(2, 100, 300, 150, 500), // 50 px < 80
      w(3, -2000, 300, -1000, 600) // autre écran
    ]
  }
  expect(buildWorld(list, 1920, 1080, 1040, 80).platforms).toEqual([])
  const full = { fg: 4, wins: [w(4, 0, 0, 1920, 1080)] }
  expect(buildWorld(full, 1920, 1080, 1040, 80).hidden).toBe(true)
})
