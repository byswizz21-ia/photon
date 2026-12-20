import { expect, test } from 'vitest'
import { brightness, LIGHT_BACKDROP, sourceCrop } from './glass'

const display = { width: 1920, height: 1080 }

test('capture : la zone de la fenêtre, aux pixels de la vidéo', () => {
  // Écran à 150 % : vidéo en pixels physiques, fenêtre en DIP.
  const crop = sourceCrop(
    { width: 2880, height: 1620 },
    display,
    { x: 730, y: 8, width: 460, height: 260 },
    false
  )
  expect(crop).toEqual({ sx: 1095, sy: 12, sw: 690, sh: 390, dx: 0, dy: 0, dw: 460, dh: 260 })
})

test('fond d’écran plus large que l’écran : centré, rogné sur les côtés', () => {
  // 3840×1080 sur 1920×1080 : facteur 1, image décalée de 960 px à gauche.
  const crop = sourceCrop(
    { width: 3840, height: 1080 },
    display,
    { x: 0, y: 0, width: 100, height: 50 },
    true
  )
  expect(crop).toMatchObject({ sx: 960, sy: 0, sw: 100, sh: 50 })
})

test('zone qui dépasse de l’écran : bornée, décalée dans la destination', () => {
  const crop = sourceCrop(display, display, { x: -20, y: -10, width: 100, height: 50 }, false)
  expect(crop).toEqual({ sx: 0, sy: 0, sw: 80, sh: 40, dx: 20, dy: 10, dw: 80, dh: 40 })
})

test('zone hors de l’image : rien', () => {
  expect(sourceCrop(display, display, { x: 2000, y: 0, width: 50, height: 50 }, false)).toBeNull()
})

// Pixels RGBA opaques, une couleur par pixel.
const rgba = (colors: number[][]): number[] => colors.flatMap((c) => [...c, 255])

test('clarté du fond : blanc 1, noir 0, moitié-moitié au milieu', () => {
  expect(brightness(rgba(Array(64).fill([255, 255, 255])))).toBeCloseTo(1)
  expect(brightness(rgba(Array(64).fill([0, 0, 0])))).toBe(0)
  expect(brightness([])).toBe(0)
  const stripes = Array.from({ length: 32 }, (_, i) => (i % 2 ? [0, 0, 0] : [255, 255, 255]))
  expect(brightness(rgba(stripes), 1)).toBeCloseTo(0.5)
  expect(brightness(rgba(Array(64).fill([240, 236, 228])))).toBeGreaterThan(LIGHT_BACKDROP)
})
