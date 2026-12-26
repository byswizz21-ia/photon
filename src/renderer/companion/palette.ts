// Couleurs du compagnon lues dans les tokens (tokens.css) d'un élément : calque et aperçus.

import type { Palette } from './pose'

export function readPalette(el: Element): Palette {
  const css = getComputedStyle(el)
  const token = (name: string): string => css.getPropertyValue(name).trim()
  return {
    accent: token('--accent'),
    eyes: token('--on-accent'),
    // Accent orange : l'inquiétude passe au rouge doux, sinon elle ne se verrait pas.
    warn: token('--warn') === token('--accent') ? token('--danger-text') : token('--warn'),
    error: token('--danger'),
    z: token('--text-muted')
  }
}
