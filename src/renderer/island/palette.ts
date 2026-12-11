// Palette de la pochette pour l'îlot (calcul pur, testé dans palette.test.ts) : 4 couleurs bien
// distinctes tirées des pixels vifs (gris, noirs et blancs ignorés), la dominante d'abord.
// vivid : liseré, lueur, onde, sur le verre sombre. deep : taches du fond « aurora » (IslandAurora.svelte),
// assez sombres pour que le texte de l'îlot reste lisible posé dessus.
import { contrast, luminance } from '../lib/music/cover'
import { hslToHex, toHsl } from '../theme/accent'

export const PALETTE_SIZE = 4

export interface CoverPalette {
  vivid: string[] // '#rrggbb', PALETTE_SIZE couleurs
  deep: string[]
}

const BINS = 24 // tranches de 15° de teinte
const MIN_GAP = 40 // ° au moins entre deux couleurs tirées de la pochette
const MIN_SHARE = 0.03 // comme coverColors : en dessous, pochette grise (pas de palette)
const MIN_SECOND = 0.015 // part minimale (pondérée) d'une couleur secondaire
const SHIFTS = [30, -30, 60, -60, 90, -90] // pochette d'une ou deux teintes : voisines ajoutées
// Jaunes assombris en tache : olive boueux. Jamais ajoutés si la pochette n'en a pas.
const muddy = (h: number): boolean => h >= 45 && h <= 80
// Texte de l'îlot (#f3f4f6) ≥ 6,5:1 et texte atténué (#a3a8b3) ≥ 3:1 sur une tache pleine.
const DEEP_MAX_LUMINANCE = 0.09
const GLASS = '#14161d' // --menu-bg-solid : couleurs vives lisibles dessus (≥ 4,5:1)

const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360
  return Math.min(d, 360 - d)
}

// Version vive de la teinte, éclaircie au besoin (bleus, violets) pour ressortir sur le verre.
function vividColor(h: number, s: number): string {
  for (let l = 0.68; l < 0.95; l += 0.01) {
    const hex = hslToHex(h, s, l)
    if (contrast(hex, GLASS) >= 4.5) return hex
  }
  return hslToHex(h, s, 0.95)
}

// Version la plus claire de la teinte qui reste sous DEEP_MAX_LUMINANCE.
function deepColor(h: number, s: number): string {
  for (let l = 0.6; l > 0.05; l -= 0.01) {
    const hex = hslToHex(h, s, l)
    if (luminance(hex) <= DEEP_MAX_LUMINANCE) return hex
  }
  return hslToHex(h, s, 0.05)
}

export function coverPalette(rgba: Uint8ClampedArray): CoverPalette | null {
  const pixels = Math.max(1, Math.floor(rgba.length / 4))
  // Par tranche de teinte : somme des couleurs pondérées par la saturation, et poids.
  const bins = Array.from({ length: BINS }, () => ({ r: 0, g: 0, b: 0, weight: 0 }))
  let total = 0
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    const [pr, pg, pb] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0]
    const [h, s, l] = toHsl(pr, pg, pb)
    if (s <= 0.25 || l < 0.15 || l > 0.85) continue
    const bin = bins[Math.floor(h / (360 / BINS)) % BINS]!
    bin.r += pr * s
    bin.g += pg * s
    bin.b += pb * s
    bin.weight += s
    total += s
  }
  if (total < MIN_SHARE * pixels) return null

  // Teintes les plus présentes, assez éloignées les unes des autres.
  const picked: [h: number, s: number][] = []
  for (const bin of [...bins].sort((a, b) => b.weight - a.weight)) {
    if (picked.length === PALETTE_SIZE || bin.weight < MIN_SECOND * pixels) break
    const [h, s] = toHsl(bin.r / bin.weight, bin.g / bin.weight, bin.b / bin.weight)
    if (picked.every(([other]) => hueGap(h, other) >= MIN_GAP)) picked.push([h, s])
  }
  // Pochette presque d'une seule teinte : teintes voisines de la dominante (camaïeu).
  const [h0, s0] = picked[0]!
  for (const shift of SHIFTS) {
    if (picked.length === PALETTE_SIZE) break
    const h = (h0 + shift + 360) % 360
    if (muddy(h) && !picked.some(([other]) => muddy(other))) continue
    if (picked.every(([other]) => hueGap(h, other) >= 20)) picked.push([h, s0])
  }
  return {
    vivid: picked.map(([h, s]) => vividColor(h, Math.max(s, 0.6))),
    deep: picked.map(([h, s]) => deepColor(h, Math.min(Math.max(s, 0.7), 0.95)))
  }
}
