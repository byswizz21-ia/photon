// Saut en rythme vers une fenêtre voisine (V5, humeur « fou ») : choix de la plateforme visée.
import type { CompanionWorld, Platform } from '../../shared/api'

export const HOP_REACH = 600 // px : centre visible du segment visé au plus à cette distance
const ON_PX = 2 // px : écart de hauteur toléré pour reconnaître la plateforme portée

// Même fenêtre (tous ses segments visibles) ou même sol.
function samePlace(a: Platform, b: Platform): boolean {
  return a.win !== null ? a.win === b.win : b.win === null && a.screen === b.screen
}

// Plateforme sous (x, y) : celle qui porte le compagnon, s'il est posé.
function carried(world: CompanionWorld, x: number, y: number): Platform | null {
  return world.platforms.find((p) => Math.abs(p.y - y) <= ON_PX && x >= p.x1 && x <= p.x2) ?? null
}

// Point visé (milieu du segment, hauteur de la plateforme) sur une plateforme du même écran,
// autre que la portée, assez large et proche ; tirée au hasard. null : aucune.
export function pickHop(
  world: CompanionWorld,
  x: number,
  y: number,
  diameter: number,
  screen: number,
  random: () => number
): { x: number; y: number } | null {
  if (world.screens.some((s) => s.id === screen && s.busy)) return null
  const here = carried(world, x, y)
  const options = world.platforms.filter((p) => {
    if (p.screen !== screen || p.x2 - p.x1 < diameter) return false
    if (here && samePlace(p, here)) return false
    return Math.hypot((p.x1 + p.x2) / 2 - x, p.y - y) <= HOP_REACH
  })
  if (!options.length) return null
  const i = Math.min(options.length - 1, Math.max(0, Math.floor(random() * options.length)))
  const p = options[i]
  if (!p) return null
  return { x: (p.x1 + p.x2) / 2, y: p.y }
}
