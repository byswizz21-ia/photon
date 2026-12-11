// Couleurs de l'îlot pendant la lecture (calcul pur, testé) : posées en variables CSS sur la
// racine par music.svelte.ts, utilisées par Island.svelte et tokens.css (--glow-island…).
import type { CoverColors } from '../lib/music/cover'

// Variables de la racine : pochette vive, sinon l'accent du thème (îlot comme sans musique).
export function tintVars(colors: CoverColors | null): Record<string, string> {
  const vibrant = colors?.vibrant
  return {
    '--island-tint': vibrant ?? 'var(--accent)',
    '--island-ink': vibrant ? colors.ink : 'var(--on-accent)',
    '--island-glass': colors?.glass ?? 'var(--menu-bg-solid)',
    '--island-wave-color': vibrant ?? 'var(--accent)'
  }
}
