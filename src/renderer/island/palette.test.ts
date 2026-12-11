import { expect, test } from 'vitest'
import { contrast } from '../lib/music/cover'
import { hslToHex } from '../theme/accent'
import { PALETTE_SIZE, coverPalette } from './palette'

const ISLAND_GLASS = '#14161d' // --menu-bg-solid, sans sa transparence
const TEXT = '#f3f4f6' // --text
const TEXT_MUTED = '#a3a8b3' // --text-muted

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
// Pochette faite de bandes égales des couleurs données.
const cover = (...hexes: string[]): Uint8ClampedArray =>
  Uint8ClampedArray.from(
    Array.from({ length: 256 }, (_, i) => [...rgb(hexes[i % hexes.length]!), 255]).flat()
  )
const hue = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = rgb(hex).map((c) => c / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return h * 60
}
const gap = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

test('pochette grise, noire ou blanche : pas de palette', () => {
  expect(coverPalette(cover('#808080'))).toBeNull()
  expect(coverPalette(cover('#000000', '#ffffff'))).toBeNull()
})

test('pochette multicolore : ses couleurs, bien distinctes, la plus présente d’abord', () => {
  const palette = coverPalette(cover('#ff3080', '#ff3080', '#20d0ff', '#ffd020', '#7040ff'))!
  expect(palette.vivid).toHaveLength(PALETTE_SIZE)
  expect(palette.deep).toHaveLength(PALETTE_SIZE)
  const hues = palette.vivid.map(hue)
  expect(gap(hues[0]!, hue('#ff3080'))).toBeLessThan(8)
  for (const source of ['#20d0ff', '#ffd020', '#7040ff'])
    expect(hues.some((h) => gap(h, hue(source)) < 8)).toBe(true)
  for (let i = 0; i < hues.length; i++)
    for (let j = i + 1; j < hues.length; j++)
      expect(gap(hues[i]!, hues[j]!)).toBeGreaterThanOrEqual(20)
})

test('pochette presque d’une seule teinte : camaïeu de teintes voisines', () => {
  const palette = coverPalette(cover('#0c1430', '#28468c', '#1c2e64'))!
  const hues = palette.vivid.map(hue)
  expect(new Set(palette.vivid).size).toBe(PALETTE_SIZE)
  for (const h of hues) expect(gap(h, hues[0]!)).toBeLessThanOrEqual(62) // 60° + arrondi du '#rrggbb'
})

test('camaïeu sans olive : pas de jaune ajouté à une pochette rose et orange', () => {
  const hues = coverPalette(cover('#ff4880', '#ff8040', '#ffaa28'))!.vivid.map(hue)
  for (const h of hues) expect(h < 45 || h > 80).toBe(true)
})

test('toute teinte : couleurs vives visibles sur le verre, texte lisible sur les taches', () => {
  for (let h = 0; h < 360; h += 10) {
    const palette = coverPalette(cover(hslToHex(h, 0.85, 0.5), hslToHex(h + 150, 0.7, 0.45)))!
    for (const vivid of palette.vivid)
      expect(contrast(vivid, ISLAND_GLASS)).toBeGreaterThanOrEqual(4.5)
    // Tache pleine (pire cas : sur le verre, elle ne peut que s'assombrir).
    for (const deep of palette.deep) {
      expect(contrast(TEXT, deep)).toBeGreaterThanOrEqual(6.5)
      expect(contrast(TEXT_MUTED, deep)).toBeGreaterThanOrEqual(3)
    }
  }
})
