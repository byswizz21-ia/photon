import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, screen: {} }))
vi.mock('./data', () => ({ data: {} }))
vi.mock('./window', () => ({ addMirror: () => {}, send: () => {} }))
vi.mock('./native', () => ({ nativeTool: () => ({ send: async () => null }) }))
const { pinBounds, visibleBounds } = await import('./desk')

const primary = { x: 0, y: 0, width: 1920, height: 1040 }
const left = { x: -1920, y: 0, width: 1920, height: 1040 }

test('widget sur un écran branché : place gardée', () => {
  const saved = { x: -1500, y: 100, width: 300, height: 200 }
  expect(visibleBounds(saved, [primary, left], primary)).toEqual(saved)
  // à moitié hors de l'écran, mais 48 px visibles : gardé
  const edge = { x: 1872, y: 100, width: 300, height: 200 }
  expect(visibleBounds(edge, [primary], primary)).toEqual(edge)
})

test('écran débranché : en haut à droite du principal, taille bornée', () => {
  expect(visibleBounds({ x: -1500, y: 100, width: 300, height: 200 }, [primary], primary)).toEqual({
    x: 1596,
    y: 24,
    width: 300,
    height: 200
  })
  expect(
    visibleBounds({ x: 5000, y: 0, width: 3000, height: 3000 }, [primary], primary)
  ).toMatchObject({ width: 1920, height: 1040 })
})

test('épinglage : taille de la carte bornée, décalé pour chaque widget déjà épinglé', () => {
  expect(pinBounds(primary, 300.4, 200, 0)).toEqual({ x: 1596, y: 24, width: 300, height: 200 })
  expect(pinBounds(primary, 300, 200, 2)).toEqual({ x: 1548, y: 72, width: 300, height: 200 })
  expect(pinBounds(primary, 10, 10, 0)).toMatchObject({ width: 120, height: 80 })
  expect(pinBounds({ x: 0, y: 0, width: 800, height: 600 }, 5000, 5000, 0)).toEqual({
    x: 0,
    y: 0,
    width: 800,
    height: 600
  })
})
