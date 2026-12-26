// Accessoire du compagnon selon ce qu'il fait : toque de diplômé en mode prof, loupe pendant une
// recherche web, bonnet de nuit quand il dort ; sinon selon l'app active (lunettes, béret). Un seul à la fois, il tombe d'en haut comme le casque.
// Le dessin est dans draw.ts.

import { WEB_STATUS, type CompanionBubble, type CompanionWear } from '../../shared/api'
import { stepSpring, type SpringState } from './springs'
import { TUNING } from './tuning'

const O = TUNING.outfit

export type Outfit = 'cap' | 'nightcap' | 'lens' | CompanionWear

export interface Wardrobe {
  worn: Outfit | null // celui qu'on dessine
  want: Outfit | null
  on: SpringState // 0 absent (au-dessus, transparent) → 1 posé
}

export const createWardrobe = (): Wardrobe => ({ worn: null, want: null, on: { x: 0, v: 0 } })

// phones : casque sur la tête, le bonnet, les lunettes et le béret laissent la place.
export function outfitFor(
  bubble: CompanionBubble | null,
  asleep: boolean,
  phones: boolean,
  wear: CompanionWear | null
): Outfit | null {
  if (asleep) return phones ? null : 'nightcap'
  if (bubble?.guide) return 'cap'
  if (bubble?.busy && bubble.messages.at(-1)?.status === WEB_STATUS) return 'lens'
  return phones ? null : wear
}

// L'ancien s'envole avant que le nouveau tombe.
export function dress(
  w: Wardrobe,
  want: Outfit | null,
  dt: number,
  reduced: boolean
): { kind: Outfit; on: number } | null {
  w.want = want
  if (w.worn !== want && w.on.x <= O.gone) {
    w.worn = want
    w.on = { x: 0, v: 0 }
  }
  const target = w.worn !== null && w.worn === want ? 1 : 0
  if (reduced) w.on = { x: target, v: 0 }
  else if (target === 1) stepSpring(w.on, 1, O.inK, O.inC, dt)
  else stepSpring(w.on, 0, O.outK, O.outC, dt)
  return w.worn && w.on.x > O.gone ? { kind: w.worn, on: Math.min(w.on.x, O.max) } : null
}

// Accessoire qui tombe ou s'envole : 60 images/s ; posé ou absent : il ne coûte rien.
export function outfitRate(w: Wardrobe): 0 | 60 {
  if (w.worn !== w.want) return 60
  if (w.worn === null) return 0
  return Math.abs(w.on.x - 1) < 0.005 && Math.abs(w.on.v) < 0.05 ? 0 : 60
}
