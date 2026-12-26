// Petits effets autour du corps : cœurs (câlin), étoiles (tournis), confettis (victoire). Comme les
// « z » du sommeil, tout se calcule depuis le début de l'émotion : aucun état à garder.

import type { Emotion } from './emotions'
import type { Palette } from './pose'

export type FxKind = 'hearts' | 'stars' | 'confetti'

export const FX_OF: Partial<Record<Emotion, FxKind>> = {
  love: 'hearts',
  dizzy: 'stars',
  cheer: 'confetti'
}

// Débord depuis le centre du corps, en R (canvas agrandi par le calque).
export const FX_REACH = 4

const PI2 = Math.PI * 2
const HEARTS = 6
const STARS = 4
const CONFETTI = 18
const LIFE_MS = 1300
const STARS_MS = 2400

// Hasard stable d'un grain : le même à chaque image.
const grain = (i: number, k: number): number => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}

function heart(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.beginPath()
  ctx.moveTo(0, 0.9 * s)
  ctx.bezierCurveTo(-1.5 * s, -0.1 * s, -0.8 * s, -1.2 * s, 0, -0.4 * s)
  ctx.bezierCurveTo(0.8 * s, -1.2 * s, 1.5 * s, -0.1 * s, 0, 0.9 * s)
  ctx.fill()
}

function star(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const r = i % 2 ? 0.45 * s : s
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.fill()
}

// t : ms depuis le début de l'émotion ; cx, cy : centre du corps ; op : opacité du corps.
export function drawFx(
  ctx: CanvasRenderingContext2D,
  kind: FxKind,
  t: number,
  cx: number,
  cy: number,
  R: number,
  op: number,
  palette: Palette
): void {
  ctx.save()
  ctx.translate(cx, cy)
  if (kind === 'hearts') {
    ctx.fillStyle = palette.error
    for (let i = 0; i < HEARTS; i++) {
      const u = (t - 150 - i * 170) / LIFE_MS
      if (u <= 0 || u >= 1) continue
      ctx.save()
      ctx.globalAlpha = op * Math.min(1, u * 6) * Math.min(1, (1 - u) * 2.5)
      const x = (grain(i, 1) * 2 - 1) * 1.1 + Math.sin(u * 6 + i) * 0.18
      ctx.translate(x * R, -(0.8 + 2.2 * u) * R)
      ctx.rotate(Math.sin(u * 5 + i) * 0.3)
      heart(ctx, (0.2 + 0.1 * grain(i, 2)) * R * Math.min(1, u * 5))
      ctx.restore()
    }
  } else if (kind === 'stars') {
    // Ronde au-dessus de la tête : celles de derrière sont plus petites et plus pâles.
    ctx.fillStyle = palette.warn
    const fade = Math.min(1, t / 200) * Math.min(1, Math.max(0, (STARS_MS - t) / 400))
    for (let i = 0; i < STARS; i++) {
      const a = t / 260 + (i * PI2) / STARS
      const near = (Math.sin(a) + 1) / 2
      ctx.save()
      ctx.globalAlpha = op * fade * (0.45 + 0.55 * near)
      ctx.translate(Math.cos(a) * 0.95 * R, (-1.25 + Math.sin(a) * 0.24) * R)
      ctx.rotate(a)
      star(ctx, (0.15 + 0.09 * near) * R)
      ctx.restore()
    }
  } else {
    const colors = [palette.accent, palette.warn, palette.error, '#ffffff']
    for (let i = 0; i < CONFETTI; i++) {
      const u = (t - 220 - grain(i, 5) * 120) / LIFE_MS
      if (u <= 0 || u >= 1) continue
      const a = -Math.PI / 2 + (grain(i, 1) * 2 - 1) * 1.1
      const far = (1.6 + 1.6 * grain(i, 2)) * (1 - (1 - u) * (1 - u))
      ctx.save()
      ctx.globalAlpha = op * Math.min(1, (1 - u) * 3)
      ctx.translate(Math.cos(a) * far * R, (Math.sin(a) * far + 2.6 * u * u) * R)
      ctx.rotate(u * 9 * (grain(i, 3) - 0.5) + i)
      ctx.scale(1, Math.cos(u * 14 + i)) // il tourne sur lui-même en tombant
      ctx.fillStyle = colors[i % colors.length] ?? palette.accent
      ctx.fillRect(-0.12 * R, -0.07 * R, 0.24 * R, 0.14 * R)
      ctx.restore()
    }
  }
  ctx.restore()
}
