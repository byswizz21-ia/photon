// Couleurs de l'îlot pendant la lecture (calcul pur, testé) : posées en variables CSS sur la
// racine par music.svelte.ts, utilisées par Island.svelte, IslandWave.svelte et tokens.css
// (--glow-island…).
import type { CoverColors } from '../lib/music/cover'
import { PALETTE_SIZE, type CoverPalette } from './palette'

// Variables de la racine : pochette vive, sinon l'accent du thème (îlot comme sans musique).
// --island-palette-1..4 : couleurs vives de la pochette (lueur, onde), la teinte à défaut.
export function tintVars(
  colors: CoverColors | null,
  palette: CoverPalette | null = null
): Record<string, string> {
  const vibrant = colors?.vibrant
  const tint = vibrant ?? 'var(--accent)'
  const vars: Record<string, string> = {
    '--island-tint': tint,
    '--island-ink': vibrant ? colors.ink : 'var(--on-accent)',
    '--island-glass': colors?.glass ?? 'var(--menu-bg-solid)',
    '--island-wave-color': tint
  }
  for (let i = 0; i < PALETTE_SIZE; i++)
    vars[`--island-palette-${i + 1}`] = (vibrant && palette?.vivid[i]) || tint
  return vars
}
