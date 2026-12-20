// Verre de l'îlot : ce qu'il y a derrière la fenêtre, flouté (src/main/islandGlass.ts envoie la
// place, src/renderer/island/glass.ts dessine). Calcul pur, testé.

// wallpaper : fond d'écran flouté (aucun coût, visible dans les vidéos) ;
// live : écran filmé sous l'îlot (fenêtres comprises), îlot absent des captures d'écran.
export type IslandGlass = 'wallpaper' | 'live'
export const ISLAND_GLASS: readonly IslandGlass[] = ['wallpaper', 'live']

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface GlassPlace {
  mode: IslandGlass
  display: { id: number; width: number; height: number } // écran de la fenêtre (DIP)
  window: Rect // fenêtre de l'îlot, relative à l'écran (DIP)
  wallpaper: number // date du fond d'écran (relit l'image quand il change), 0 : aucun
}

// Partie de l'image source à dessiner (pixels de la source) et où (DIP, relatif au coin de
// `area`). cover : image qui remplit l'écran en gardant ses proportions (fond d'écran « Remplir »),
// sinon étirée sur l'écran (capture). Hors de la source : rien à dessiner (null).
export function sourceCrop(
  source: { width: number; height: number },
  display: { width: number; height: number },
  area: Rect,
  cover: boolean
): {
  sx: number
  sy: number
  sw: number
  sh: number
  dx: number
  dy: number
  dw: number
  dh: number
} | null {
  let kx = display.width / source.width
  let ky = display.height / source.height
  if (cover) kx = ky = Math.max(kx, ky)
  const ox = (display.width - source.width * kx) / 2 // bord de l'image à l'écran (DIP)
  const oy = (display.height - source.height * ky) / 2
  // Zone à l'écran, bornée à l'image affichée.
  const left = Math.max(area.x, ox)
  const top = Math.max(area.y, oy)
  const right = Math.min(area.x + area.width, ox + source.width * kx)
  const bottom = Math.min(area.y + area.height, oy + source.height * ky)
  if (right <= left || bottom <= top) return null
  return {
    sx: (left - ox) / kx,
    sy: (top - oy) / ky,
    sw: (right - left) / kx,
    sh: (bottom - top) / ky,
    dx: left - area.x,
    dy: top - area.y,
    dw: right - left,
    dh: bottom - top
  }
}

// Fond derrière la fenêtre plus clair que ça (luminance moyenne, 0 à 1) : « clair » (tokens.css).
export const LIGHT_BACKDROP = 0.6

// Luminance moyenne (0 à 1) de pixels RGBA, un pixel sur `step` : l'image est déjà réduite.
export function brightness(data: ArrayLike<number>, step = 16): number {
  let sum = 0
  let count = 0
  for (let i = 0; i + 2 < data.length; i += 4 * step) {
    sum += (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255
    count++
  }
  return count ? sum / count : 0
}
