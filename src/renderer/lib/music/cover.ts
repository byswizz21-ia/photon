// Couleurs tirées d'une pochette : calcul pur (sans DOM) à partir des pixels d'une image réduite.
// average : couleur moyenne (halo des lecteurs) ; vibrant : teinte dominante parmi les pixels vifs,
// rendue lisible sur le verre sombre (null : pochette grise) ; ink : texte posé sur vibrant ;
// glass : version très sombre de vibrant, pour teinter le verre sous du texte blanc.
import { hexToRgb, hslToHex, toHsl } from '../../theme/accent'

export interface CoverColors {
  average: string // 'rgb(r g b)'
  vibrant: string | null // '#rrggbb'
  ink: string // '#rrggbb'
  glass: string | null // '#rrggbb'
}

const BINS = 12 // tranches de 30° de teinte
const MIN_SHARE = 0.03 // part de pixels vifs (pondérée) sous laquelle la pochette est « grise »
const WHITE = '#ffffff'
const DARK = '#07080b'

// Luminance relative WCAG d'une couleur '#rrggbb'.
export function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// Rapport de contraste WCAG (1 à 21).
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// Texte le plus lisible sur `bg` : blanc ou presque noir.
export const inkOn = (bg: string): string =>
  contrast(bg, WHITE) >= contrast(bg, DARK) ? WHITE : DARK

export function coverColors(rgba: Uint8ClampedArray): CoverColors {
  const pixels = Math.max(1, Math.floor(rgba.length / 4))
  let [r, g, b] = [0, 0, 0]
  // Par tranche de teinte : somme des couleurs pondérées par la saturation, et poids.
  const bins = Array.from({ length: BINS }, () => [0, 0, 0, 0])
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    const [pr, pg, pb] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0]
    r += pr
    g += pg
    b += pb
    const [h, s, l] = toHsl(pr, pg, pb)
    if (s <= 0.25 || l < 0.15 || l > 0.85) continue
    const bin = bins[Math.floor(h / (360 / BINS)) % BINS]!
    bin[0]! += pr * s
    bin[1]! += pg * s
    bin[2]! += pb * s
    bin[3]! += s
  }
  const average = `rgb(${Math.round(r / pixels)} ${Math.round(g / pixels)} ${Math.round(b / pixels)})`
  const top = bins.reduce((best, bin) => (bin[3]! > best[3]! ? bin : best))
  const weight = top[3]!
  if (weight < MIN_SHARE * pixels) return { average, vibrant: null, ink: WHITE, glass: null }
  const [h, s] = toHsl(top[0]! / weight, top[1]! / weight, top[2]! / weight)
  // Même bornes que l'accent « auto » du fond : lisible sur le verre sombre.
  const vibrant = hslToHex(h, Math.max(s, 0.55), 0.7)
  // Verre : teinte gardée, très sombre, pour que le texte blanc reste lisible (contraste ≥ 7).
  const glass = hslToHex(h, Math.min(s, 0.5), 0.12)
  return { average, vibrant, ink: inkOn(vibrant), glass }
}
