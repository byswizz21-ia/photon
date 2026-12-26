// Jeux de souris et de mots : ce que le curseur fait autour de lui (tours, passage éclair) et les
// mots gentils ou drôles qu'on lui écrit. Pur ; les effets sont des émotions (emotions.ts).

import type { Emotion } from './emotions'
import { TUNING } from './tuning'

const P = TUNING.play

export interface Toy {
  at: { x: number; y: number; t: number } | null
  angle: number // tour en cours autour de lui, radians signés
  since: number
  startled: number // dernier sursaut
}

export const createToy = (): Toy => ({ at: null, angle: 0, since: 0, startled: -1e9 })

// Curseur à (x, y), corps centré en (cx, cy) de diamètre d. Renvoie l'émotion déclenchée.
export function watchCursor(
  toy: Toy,
  at: { x: number; y: number },
  cx: number,
  cy: number,
  d: number,
  now: number
): Emotion | null {
  const last = toy.at
  toy.at = { ...at, t: now }
  if (!last || now - last.t > P.gapMs) {
    toy.angle = 0
    toy.since = now
    return null
  }
  const dist = Math.hypot(at.x - cx, at.y - cy)
  // Tourner autour de lui : l'angle balayé s'additionne, un demi-tour en arrière l'annule.
  if (dist > P.circleMax * d || now - toy.since > P.circleMs) {
    toy.angle = 0
    toy.since = now
  } else {
    let turn = Math.atan2(at.y - cy, at.x - cx) - Math.atan2(last.y - cy, last.x - cx)
    if (turn > Math.PI) turn -= 2 * Math.PI
    else if (turn < -Math.PI) turn += 2 * Math.PI
    if (Math.sign(turn) !== Math.sign(toy.angle) && Math.abs(turn) > 0.05) {
      toy.angle = 0
      toy.since = now
    }
    toy.angle += turn
    if (Math.abs(toy.angle) >= P.circles * 2 * Math.PI) {
      toy.angle = 0
      toy.since = now
      return 'dizzy'
    }
  }
  // Passage éclair tout près : il sursaute, pas plus d'une fois de temps en temps.
  const speed = Math.hypot(at.x - last.x, at.y - last.y) / Math.max(1, now - last.t)
  if (speed < P.fast || now - toy.startled < P.startleRestMs) return null
  if (segmentDistance(last, at, cx, cy) > P.near * d) return null
  toy.startled = now
  return 'surprised'
}

function segmentDistance(
  a: { x: number; y: number },
  b: { x: number; y: number },
  x: number,
  y: number
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const u = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(a.x + u * dx - x, a.y + u * dy - y)
}

// Accents retirés, bornes de mots simples : « t'es trop mignon », « MERCI !! », « fais un salto ».
const WORDS: readonly (readonly [RegExp, Emotion])[] = [
  [/\b(salto|pirouette|galipette|roulade)\b/, 'flip'],
  [/\b(je t ?aime|je t ?adore|mignon|trop chou|calin|bisous?)\b/, 'love'],
  [/\b(merci|thanks|bien joue|bravo|t es (trop )?(fort|bon|genial)|parfait)\b/, 'love'],
  [/\b(j ai (reussi|fini|gagne)|ca marche|victoire|youpi|on a gagne)\b/, 'cheer'],
  [/^(salut|coucou|hello|bonjour|bonsoir|yo|hey|wesh)\b/, 'hello'],
  [/\b(bouh|attention derriere)\b/, 'surprised']
]
const MAX_WORDS = 14 // une vraie demande n'est pas un mot doux

export function reactionTo(text: string): Emotion | null {
  const plain = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!plain || plain.split(' ').length > MAX_WORDS) return null
  return WORDS.find(([words]) => words.test(plain))?.[1] ?? null
}
