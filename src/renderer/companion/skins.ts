// Skins du compagnon : la forme du corps et les traits qui vont avec. La couleur vient du thème et la
// matière (verre, bonbon…) du réglage, draw.ts les applique à n'importe quelle silhouette.
// Tout est en rayons R, centre du corps à l'origine, bas du corps à y = 1.

import type { CompanionSkin } from '../../shared/model'

const PI = Math.PI

// Ce qui bouge dans une silhouette, sans rien ajouter à l'animation du corps.
export interface SkinMotion {
  t: number // ms ; 0 en mouvement réduit
  lean: number // -0.4..0.4 : oreilles, queue et flamme en retard sur le corps
  tuck: number // 0..1 : couvre-chef ou casque, ce qui dépasse se fait plus petit
}

// Couleurs des traits, prises dans la palette et les teintes du corps.
export interface SkinInk {
  light: string
  dark: string
  night: string // écran du robot, sombre quel que soit l'accent
  ink: string // yeux
  blush: string
  lamp: string
}

// Au plus loin du centre, tout compris (canvas de Companion.svelte).
export const SKIN_REACH = 2.5

// Contour du corps, en un seul tracé fermé (le remplissage, le reflet et le liseré le suivent).
export function traceSkin(
  ctx: CanvasRenderingContext2D,
  skin: CompanionSkin,
  R: number,
  m: SkinMotion
): void {
  ctx.save()
  ctx.scale(R, R)
  ctx.beginPath()
  if (skin === 'cat') cat(ctx, m)
  else if (skin === 'bunny') bunny(ctx, m)
  else if (skin === 'ghost') ghost(ctx, m)
  else if (skin === 'flame') flame(ctx, m, 1)
  else if (skin === 'robot') ctx.roundRect(-1, -0.9, 2, 1.9, 0.46)
  else ctx.arc(0, 0, 1, 0, 2 * PI)
  ctx.closePath()
  ctx.restore() // le tracé garde ses coordonnées
}

function cat(ctx: CanvasRenderingContext2D, m: SkinMotion): void {
  const tip = 1.42 - 0.12 * m.tuck
  const x = m.lean * 0.3
  ctx.arc(0, 0, 1, -0.5, PI + 0.5)
  ctx.arcTo(-0.92 + x, -tip, -0.27, -0.96, 0.13)
  ctx.lineTo(-0.27, -0.96)
  ctx.arc(0, 0, 1, -PI / 2 - 0.27, -PI / 2 + 0.27)
  ctx.arcTo(0.92 + x, -tip, 0.88, -0.48, 0.13)
}

function bunny(ctx: CanvasRenderingContext2D, m: SkinMotion): void {
  const h = 1 - 0.4 * m.tuck
  const y = (v: number): number => -0.85 - (v - 0.85) * h
  const ear = (side: number, from: number, to: number, fold: number): void => {
    // from, to : pied de l'oreille ; fold : pointe qui penche vers l'extérieur
    const top = side * (0.5 + fold) + m.lean
    ctx.bezierCurveTo(from * 1.25, y(1.5), top - 0.36 * Math.sign(to - from), y(2.2), top, y(2.2))
    ctx.bezierCurveTo(
      top + 0.32 * Math.sign(to - from),
      y(2.2),
      to * 1.1,
      y(1.5),
      to,
      -Math.sqrt(1 - to * to)
    )
  }
  ctx.arc(0, 0, 1, -PI / 2 + 0.72, 1.5 * PI - 0.72)
  ear(-1, -0.66, -0.1, 0)
  ctx.lineTo(0.1, -0.995)
  ear(1, 0.1, 0.66, 0.16)
}

function ghost(ctx: CanvasRenderingContext2D, m: SkinMotion): void {
  // Drap : trois vagues qui ondulent en bas
  const wave = (i: number): number => 0.05 * Math.sin(m.t / 420 + i * 1.9)
  ctx.arc(0, 0, 1, PI, 2 * PI)
  ctx.lineTo(1.04, 0.84)
  for (let i = 0; i < 3; i++) {
    const x = 1.04 - (i * 2.08) / 3
    ctx.quadraticCurveTo(
      x - 0.35,
      1.24 + wave(i),
      x - 2.08 / 3,
      0.78 + (i < 2 ? wave(i + 1) : 0.06)
    )
  }
}

// size : 1 le corps, moins pour le cœur clair
function flame(ctx: CanvasRenderingContext2D, m: SkinMotion, size: number): void {
  const h = 1 - 0.4 * m.tuck
  const x = (0.12 + 0.1 * Math.sin(m.t / 230) + 0.05 * Math.sin(m.t / 97)) * size + m.lean
  const y = -1 - (0.95 + 0.07 * Math.sin(m.t / 170)) * h * size
  const lick = -1 - (0.3 + 0.08 * Math.sin(m.t / 140 + 1)) * h * size
  const left = -1 - (0.12 + 0.08 * Math.sin(m.t / 155 + 2)) * h * size
  ctx.arc(0, 0, 1, -0.1, PI + 0.1)
  // Langue de gauche, la grande, puis celle de droite
  ctx.bezierCurveTo(-1.08, -0.55, -0.86, -0.8, -0.8 + m.lean * 0.6, left)
  ctx.quadraticCurveTo(-0.62, -0.98, -0.42, -0.98)
  ctx.bezierCurveTo(-0.2, -1.15, x - 0.06, -1.4, x, y)
  ctx.bezierCurveTo(x + 0.02, -1.35, 0.36, -1.12, 0.42, -0.86)
  ctx.quadraticCurveTo(0.62, -1, 0.66 + m.lean * 0.6, lick)
  ctx.bezierCurveTo(0.8, -0.95, 1.02, -0.6, Math.cos(0.1), -Math.sin(0.1))
}

// Derrière le corps : queue du chat, pompon du lapin, antenne et boulons du robot.
export function drawSkinBack(
  ctx: CanvasRenderingContext2D,
  skin: CompanionSkin,
  R: number,
  m: SkinMotion,
  c: SkinInk
): void {
  if (skin !== 'cat' && skin !== 'bunny' && skin !== 'robot') return
  ctx.save()
  ctx.scale(R, R)
  ctx.lineCap = 'round'
  if (skin === 'cat') {
    const s = 0.16 * Math.sin(m.t / 700) + m.lean
    ctx.strokeStyle = c.dark
    ctx.lineWidth = 0.25
    ctx.beginPath()
    ctx.moveTo(0.6, 0.72)
    ctx.bezierCurveTo(1.35, 0.95, 1.55, 0.35, 1.3 + s, -0.12)
    ctx.stroke()
  } else if (skin === 'bunny') {
    ctx.fillStyle = c.light
    ctx.beginPath()
    ctx.arc(1, 0.56, 0.27, 0, 2 * PI)
    ctx.fill()
  } else {
    ctx.fillStyle = c.dark
    ctx.beginPath()
    ctx.roundRect(-1.2, -0.22, 2.4, 0.5, 0.12)
    ctx.fill()
    const up = 1 - 0.75 * m.tuck
    const x = m.lean * 0.7
    const y = -0.9 - 0.52 * up
    ctx.strokeStyle = c.dark
    ctx.lineWidth = 0.11
    ctx.beginPath()
    ctx.moveTo(0, -0.85)
    ctx.quadraticCurveTo(0, y + 0.2, x, y)
    ctx.stroke()
    ctx.fillStyle = c.lamp
    ctx.beginPath()
    ctx.arc(x, y, 0.17, 0, 2 * PI)
    ctx.fill()
  }
  ctx.restore()
}

// Sur le corps, sous les yeux : creux des oreilles, cœur de la flamme, écran du robot.
export function drawSkinFront(
  ctx: CanvasRenderingContext2D,
  skin: CompanionSkin,
  R: number,
  op: number,
  m: SkinMotion,
  c: SkinInk
): void {
  if (skin === 'ball' || skin === 'ghost') return
  ctx.save()
  ctx.scale(R, R)
  if (skin === 'cat') {
    ctx.globalAlpha = op * 0.5
    ctx.fillStyle = c.blush
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 0.82 + m.lean * 0.25, -1.2 + 0.1 * m.tuck)
      ctx.lineTo(side * 0.76, -0.74)
      ctx.lineTo(side * 0.45, -0.94)
      ctx.fill()
    }
  } else if (skin === 'bunny') {
    ctx.globalAlpha = op * 0.45
    ctx.strokeStyle = c.blush
    ctx.lineCap = 'round'
    ctx.lineWidth = 0.17
    const y = -0.85 - 1.02 * (1 - 0.4 * m.tuck)
    ctx.beginPath()
    ctx.moveTo(-0.43, -1.12)
    ctx.quadraticCurveTo(-0.5, -1.5, -0.5 + m.lean * 0.8, y)
    ctx.moveTo(0.43, -1.12)
    ctx.quadraticCurveTo(0.54, -1.5, 0.64 + m.lean * 0.8, y)
    ctx.stroke()
  } else if (skin === 'flame') {
    ctx.translate(0, 0.34)
    ctx.scale(0.66, 0.66)
    ctx.globalAlpha = op * 0.6
    ctx.fillStyle = c.light
    ctx.beginPath()
    flame(ctx, m, 0.8)
    ctx.fill()
  } else {
    ctx.fillStyle = c.night
    ctx.beginPath()
    ctx.roundRect(-0.76, -0.56, 1.52, 1.12, 0.32)
    ctx.fill()
  }
  ctx.restore()
}

// Museau et bouche, qui suivent le regard comme les yeux (ox, oy en rayons).
export function drawSkinFace(
  ctx: CanvasRenderingContext2D,
  skin: CompanionSkin,
  R: number,
  op: number,
  ox: number,
  oy: number,
  c: SkinInk
): void {
  if (skin === 'ball' || skin === 'flame') return
  ctx.save()
  ctx.scale(R, R)
  ctx.translate(ox, oy)
  ctx.lineCap = 'round'
  ctx.lineWidth = 0.065
  ctx.strokeStyle = skin === 'robot' ? c.light : c.ink
  ctx.fillStyle = c.ink
  ctx.globalAlpha = op * 0.85
  ctx.beginPath()
  if (skin === 'cat' || skin === 'bunny') {
    // Truffe, puis bouche en « ω »
    ctx.ellipse(0, 0.27, 0.08, 0.055, 0, 0, 2 * PI)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(-0.1, 0.36, 0.1, 0.1, PI - 0.3)
    ctx.moveTo(0.2, 0.37)
    ctx.arc(0.1, 0.36, 0.1, 0.1, PI - 0.1)
    ctx.stroke()
    if (skin === 'cat') {
      ctx.globalAlpha = op * 0.45
      ctx.lineWidth = 0.05
      ctx.beginPath()
      for (const side of [-1, 1])
        for (const k of [0, 1]) {
          ctx.moveTo(side * 0.66, 0.24 + 0.15 * k)
          ctx.lineTo(side * 1.06, 0.16 + 0.24 * k)
        }
      ctx.stroke()
    }
  } else if (skin === 'ghost') {
    ctx.ellipse(0, 0.38, 0.1, 0.13, 0, 0, 2 * PI)
    ctx.fill()
  } else {
    ctx.moveTo(-0.14, 0.34)
    ctx.lineTo(0.14, 0.34)
    ctx.stroke()
  }
  ctx.restore()
}
