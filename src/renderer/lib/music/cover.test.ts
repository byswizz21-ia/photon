import { describe, expect, test } from 'vitest'
import { hexToRgb, hslToHex, toHsl, type Rgb } from '../../theme/accent'
import { contrast, coverColors, inkOn } from './cover'

// n pixels de chaque couleur.
const pixels = (...groups: [Rgb, number][]): Uint8ClampedArray =>
  Uint8ClampedArray.from(groups.flatMap(([[r, g, b], n]) => Array(n).fill([r, g, b, 255]).flat()))

const hue = (hex: string): number => toHsl(...hexToRgb(hex))[0]

describe('coverColors', () => {
  test('pochette grise : pas de couleur vive ni de teinte du verre', () => {
    const colors = coverColors(pixels([[128, 128, 128], 50], [[0, 0, 0], 50]))
    expect(colors.vibrant).toBeNull()
    expect(colors.glass).toBeNull()
    expect(colors.average).toBe('rgb(64 64 64)')
  })

  test('prend la teinte dominante, pas la moyenne de deux teintes', () => {
    // Rouge majoritaire et bleu : la moyenne donnerait du violet.
    const { vibrant } = coverColors(pixels([[200, 30, 30], 60], [[30, 30, 200], 40]))
    const h = hue(vibrant!)
    expect(Math.min(h, 360 - h)).toBeLessThan(10)
  })

  test('quelques pixels vifs sur fond gris ne suffisent pas', () => {
    expect(coverColors(pixels([[200, 30, 30], 1], [[120, 120, 120], 99])).vibrant).toBeNull()
  })

  test('tableau vide : moyenne noire, rien de vif', () => {
    expect(coverColors(new Uint8ClampedArray())).toEqual({
      average: 'rgb(0 0 0)',
      vibrant: null,
      ink: '#ffffff',
      glass: null
    })
  })

  test('texte toujours lisible, quelle que soit la teinte', () => {
    for (let h = 0; h < 360; h += 15) {
      const [r, g, b] = hexToRgb(hslToHex(h, 0.9, 0.5))
      const { vibrant, ink, glass } = coverColors(pixels([[r, g, b], 10]))
      expect(contrast(vibrant!, ink)).toBeGreaterThanOrEqual(4.4) // texte sur l'accent
      expect(contrast(glass!, '#ffffff')).toBeGreaterThanOrEqual(7) // texte blanc sur le verre
      expect(contrast(vibrant!, '#090a0e')).toBeGreaterThanOrEqual(4.5) // accent sur le verre
    }
  })
})

describe('contrast', () => {
  test('blanc sur noir : 21 ; même couleur : 1', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21)
    expect(contrast('#336699', '#336699')).toBe(1)
  })

  test('inkOn choisit le texte le plus contrasté', () => {
    expect(inkOn('#ffff00')).toBe('#07080b')
    expect(inkOn('#1a1a80')).toBe('#ffffff')
  })
})
