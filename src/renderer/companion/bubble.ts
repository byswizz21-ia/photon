// Bulle du compagnon, logique pure : où la poser autour du corps, et quelle émotion prendre
// quand la conversation change. Coordonnées du calque (px CSS), origine en haut à gauche.

import type { CompanionBubble } from '../../shared/api'
import type { Emotion } from './emotions'

export const BUBBLE_WIDTH = 360 // largeur au plus (SPEC › Parole)
export const BUBBLE_HEIGHT = 0.5 // part de la hauteur de la zone, au plus
export const MARGIN = 8 // écart minimal aux bords de l'écran
export const GAP = 14 // du bord du corps au bord de la bulle, pointe comprise
export const TAIL_INSET = 22 // la pointe reste hors des coins arrondis

export type BubbleSide = 'top' | 'bottom' | 'left' | 'right'

export interface BubblePlacement {
  x: number // coin haut gauche
  y: number
  side: BubbleSide // côté du corps où elle s'ouvre ; la pointe est sur le bord opposé
  tail: number // position de la pointe le long de ce bord (depuis la gauche ou le haut)
}

export interface BubbleInput {
  cx: number // centre du corps
  cy: number
  r: number // rayon du corps
  width: number // taille mesurée de la bulle
  height: number
  area: { width: number; height: number } // zone du calque
  prev: BubbleSide | null // côté de l'image précédente : gardé tant qu'il convient
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi)

// Taille maximale dans une zone (la bulle défile au-delà).
export function bubbleLimits(area: { width: number; height: number }): {
  width: number
  height: number
} {
  return {
    width: Math.max(0, Math.min(BUBBLE_WIDTH, area.width - 2 * MARGIN)),
    height: Math.max(0, Math.floor(area.height * BUBBLE_HEIGHT))
  }
}

// Place libre de chaque côté du corps, bulle et marges déduites.
function room(o: BubbleInput): Record<BubbleSide, number> {
  const near = o.r + GAP + MARGIN
  return {
    top: o.cy - near,
    bottom: o.area.height - o.cy - near,
    left: o.cx - near,
    right: o.area.width - o.cx - near
  }
}

const vertical = (side: BubbleSide): boolean => side === 'top' || side === 'bottom'

// Côté qui a le plus de place (au-dessus ou en dessous d'abord) ; le précédent s'il convient
// encore, pour ne pas sauter d'un côté à l'autre pendant un vol.
export function chooseSide(o: BubbleInput): BubbleSide {
  const space = room(o)
  const fits = (side: BubbleSide): boolean => space[side] >= (vertical(side) ? o.height : o.width)
  if (o.prev && fits(o.prev)) return o.prev
  const best = (a: BubbleSide, b: BubbleSide): BubbleSide => (space[a] >= space[b] ? a : b)
  const v = best('top', 'bottom')
  if (fits(v)) return v
  const h = best('left', 'right')
  if (fits(h)) return h
  // Rien ne suffit : le côté le moins serré.
  const ratio = (side: BubbleSide): number =>
    space[side] / Math.max(1, vertical(side) ? o.height : o.width)
  return ratio(v) >= ratio(h) ? v : h
}

export function placeBubble(o: BubbleInput): BubblePlacement {
  const side = chooseSide(o)
  const { width: w, height: h, area } = o
  const near = o.r + GAP
  // Gardée dans la zone ; si elle est plus grande, collée en haut à gauche.
  const fitX = (x: number): number => Math.max(MARGIN, Math.min(x, area.width - MARGIN - w))
  const fitY = (y: number): number => Math.max(MARGIN, Math.min(y, area.height - MARGIN - h))
  if (vertical(side)) {
    const x = fitX(o.cx - w / 2)
    const y = fitY(side === 'top' ? o.cy - near - h : o.cy + near)
    return { x, y, side, tail: clamp(o.cx - x, TAIL_INSET, Math.max(TAIL_INSET, w - TAIL_INSET)) }
  }
  const y = fitY(o.cy - h / 2)
  const x = fitX(side === 'left' ? o.cx - near - w : o.cx + near)
  return { x, y, side, tail: clamp(o.cy - y, TAIL_INSET, Math.max(TAIL_INSET, h - TAIL_INSET)) }
}

// Où en est la conversation, du point de vue du personnage.
type Phase = 'idle' | 'thinking' | 'writing' | 'worried'

function phaseOf(b: CompanionBubble): Phase {
  if (b.approval) return 'worried'
  if (!b.busy) return 'idle'
  const last = b.messages.at(-1)
  return last?.role === 'assistant' && last.text ? 'writing' : 'thinking'
}

// Émotion à prendre quand l'état de la bulle change (SPEC › Personnage) ; null : aucun changement.
// prev null : premier état reçu, ou corps qui arrive d'un autre écran.
export function bubbleEmotion(prev: CompanionBubble | null, next: CompanionBubble): Emotion | null {
  const before = prev ? phaseOf(prev) : 'idle'
  const after = phaseOf(next)
  if (before === after) return null
  if (after === 'worried') return 'worried'
  if (after === 'thinking') return 'thinking'
  if (after === 'writing') return 'neutral' // les mots arrivent : il ne réfléchit plus
  // Réponse finie.
  const last = next.messages.at(-1)
  if (last?.role === 'assistant' && last.error) return 'error'
  return prev?.conversation === next.conversation ? 'happy' : 'neutral'
}
