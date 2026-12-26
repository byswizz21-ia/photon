// Pose du compagnon à un instant : ce que behavior.ts calcule et ce que draw.ts dessine.
// Valeurs et noms repris de BASE dans design/compagnon/companion.js.

import type { CompanionMaterial, CompanionSkin } from '../../shared/model'
import type { FxKind } from './fx'
import type { Outfit } from './outfit'

export interface Pose {
  x: number // point de contact (milieu du bas du corps), en pixels du canvas
  y: number
  sx: number // étirement horizontal (1 = rond)
  sy: number // étirement vertical
  rot: number // inclinaison en degrés
  piv: number // 1 : l'inclinaison pivote autour du point de contact, 0 : autour du centre
  sc: number // échelle du corps
  op: number // opacité (0 = caché)
  eyeOpen: number // 0 fermés, 1 ouverts
  gx: number // regard, -1..1
  gy: number
  eyeScale: number // 1 normal, 1,35 surpris
  eyeArc: number // yeux en arcs fermés vers le haut (Content)
  eyeLine: number // yeux fermés en trait (Endormi)
  eyeCross: number // yeux en croix (Erreur)
  halo: number // intensité du halo
  haloScale: number
  warn: number // teinte vers --accent-orange (Inquiet)
  err: number // teinte vers --danger (Erreur)
  ring: number // anneau d'éclair (Surpris) : rayon en R
  ringOp: number
  spin: number // rotation du reflet en degrés (Réfléchit)
  spark: number // étincelle en orbite (Réfléchit)
}

export const BASE_POSE: Readonly<Pose> = {
  x: 0,
  y: 0,
  sx: 1,
  sy: 1,
  rot: 0,
  piv: 0,
  sc: 1,
  op: 1,
  eyeOpen: 1,
  gx: 0,
  gy: 0,
  eyeScale: 1,
  eyeArc: 0,
  eyeLine: 0,
  eyeCross: 0,
  halo: 0.6,
  haloScale: 1,
  warn: 0,
  err: 0,
  ring: 1,
  ringOp: 0,
  spin: 0,
  spark: 0
}

// Copie de traînée : position passée du corps, qui s'efface.
export interface TrailDot {
  x: number
  y: number
  sy: number
  s: number // rayon en R
  a: number // opacité
}

// Note de musique qui s'envole (V5), en coordonnées globales.
export interface GrooveNote {
  x: number
  y: number
  size: number // px
  rot: number // radians
  a: number // opacité
  glyph: '♪' | '♫'
}

// Ce que la danse ajoute au dessin (V5) : casque, aura spectre, notes.
export interface GrooveLook {
  phones: number // casque : 0 absent (au-dessus, transparent) → 1 posé
  bass: number // 0..1 pulsation des écouteurs et de l'aura
  ring: number // opacité de l'aura spectre 0..1
  bands: readonly number[] // GROOVE_BANDS valeurs 0..1
  spin: number // rotation de l'aura, radians
  notes: GrooveNote[]
}

// Tout ce qu'il faut pour dessiner une image.
export interface Figure {
  pose: Pose
  radius: number // rayon R en pixels du canvas, avant pose.sc
  trail: TrailDot[] // vide au repos et en mouvement réduit
  stretch: { angle: number; along: number; across: number } | null // étirement de vitesse
  zzz: number | null // ms depuis l'endormissement (petits « z »), null éveillé
  groove?: GrooveLook // posé par dance.ts quand la musique joue
  ground?: number // hauteur du bord sous lui : ombre et lueur au sol ; absent : en l'air, tenu
  material?: CompanionMaterial // matière du corps ; absent : verre
  skin?: CompanionSkin // forme du corps (skins.ts) ; absent : boule
  t?: number // ms, pour ce qui bouge tout seul dans un skin ; absent : immobile
  fx?: { kind: FxKind; t: number } // cœurs, étoiles, confettis : ms depuis le début
  outfit?: { kind: Outfit; on: number } | null // accessoire (outfit.ts), 0 absent → 1 posé
  listening?: number // mode écoute sans musique reconnue : niveau du micro 0..1 (petites ondes)
}

// Couleurs lues dans les tokens (tokens.css) par le calque, jamais écrites en dur.
export interface Palette {
  accent: string // --accent du thème
  eyes: string // --on-accent
  warn: string // --accent-orange
  error: string // --danger
  z: string // --text-muted ou équivalent
}
