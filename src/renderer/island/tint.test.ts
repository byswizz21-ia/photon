import { expect, test } from 'vitest'
import { hslToHex } from '../theme/accent'
import { contrast, coverColors } from '../lib/music/cover'
import { coverPalette } from './palette'
import { tintVars } from './tint'

const ISLAND_GLASS = '#14161d' // --menu-bg-solid, sans sa transparence
const TEXT = '#f3f4f6' // --text

// Pochette unie d'une teinte donnée.
const cover = (hue: number): Uint8ClampedArray => {
  const hex = hslToHex(hue, 0.8, 0.5)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return Uint8ClampedArray.from(Array(64).fill([r, g, b, 255]).flat())
}

test('sans pochette ou pochette grise : accent du thème, îlot comme sans musique', () => {
  const theme = {
    '--island-tint': 'var(--accent)',
    '--island-ink': 'var(--on-accent)',
    '--island-glass': 'var(--menu-bg-solid)',
    '--island-wave-color': 'var(--accent)',
    '--island-palette-1': 'var(--accent)',
    '--island-palette-2': 'var(--accent)',
    '--island-palette-3': 'var(--accent)',
    '--island-palette-4': 'var(--accent)',
    '--island-deep-1': 'rgb(20 22 34)',
    '--island-deep-2': 'rgb(20 22 34)',
    '--island-deep-3': 'rgb(20 22 34)',
    '--island-deep-4': 'rgb(20 22 34)'
  }
  expect(tintVars(null)).toEqual(theme)
  const grey = Uint8ClampedArray.from(Array(64).fill([128, 128, 128, 255]).flat())
  expect(tintVars(coverColors(grey), coverPalette(grey))).toEqual(theme)
})

test('palette de la pochette en variables, la teinte à défaut', () => {
  const pixels = cover(200)
  const palette = coverPalette(pixels)!
  const vars = tintVars(coverColors(pixels), palette)
  expect(vars['--island-palette-1']).toBe(palette.vivid[0])
  expect(vars['--island-palette-4']).toBe(palette.vivid[3])
  expect(tintVars(coverColors(pixels))['--island-palette-2']).toBe(vars['--island-tint'])
})

test('toute teinte de pochette reste lisible sur le verre de l’îlot, et le texte sur le verre teinté', () => {
  for (let hue = 0; hue < 360; hue += 15) {
    const vars = tintVars(coverColors(cover(hue)))
    const tint = vars['--island-tint']!
    expect(tint).toMatch(/^#[0-9a-f]{6}$/)
    expect(vars['--island-wave-color']).toBe(tint)
    expect(contrast(tint, ISLAND_GLASS)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars['--island-ink']!, tint)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(TEXT, vars['--island-glass']!)).toBeGreaterThanOrEqual(7)
  }
})
