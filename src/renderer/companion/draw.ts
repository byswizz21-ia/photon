// Dessin du compagnon en canvas 2D : halo, corps de lumière, yeux, « z » du sommeil, traînée.
// Repris de la planche (design/compagnon/companion.js, drawCompanion).

export interface Pose {
  x: number // bas-centre, px
  y: number
  R: number
  sx: number
  sy: number
  rot: number // degrés
  op: number
  eyeOpen: number // 0 fermés, 1 ouverts
  eyeScale: number
  eyeArc: number // yeux en arc (content)
  eyeLine: number // yeux fermés en trait (endormi)
  gx: number // regard, −1..1
  gy: number
  halo: number
  haloScale: number
  ring: number // éclair (surpris) : échelle et opacité
  ringOp: number
  stretch: { a: number; along: number; across: number } | null // étirement de vitesse
  trail: { x: number; y: number; s: number; a: number }[]
  zzz: number | null // ms depuis l'endormissement
}

export interface Palette {
  c0: string
  c1: string
  c2: string
  c3: string
  rgb: string
  accent: string
}

const PI2 = Math.PI * 2
const INK = '#07080B'
const Z_INK = 'rgba(235, 240, 255, 0.9)'
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

// Accent CSS (n'importe quelle forme) → dégradé du corps.
export function palette(ctx: CanvasRenderingContext2D, accent: string): Palette {
  ctx.fillStyle = '#7cc4ff'
  ctx.fillStyle = accent // couleur invalide : ignorée, l'accent par défaut reste
  const css = String(ctx.fillStyle)
  const m = css.startsWith('#')
    ? [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16))
    : (css.match(/[\d.]+/g) ?? ['124', '196', '255']).slice(0, 3).map(Number)
  const mix = (t: number, to: number): string =>
    `rgb(${m.map((v) => Math.round(v + (to - v) * t)).join(',')})`
  return {
    c0: '#ffffff',
    c1: mix(0.65, 255),
    c2: mix(0, 0),
    c3: mix(0.28, 0),
    rgb: m.join(','),
    accent: css
  }
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rgb: string,
  a: number
): void {
  if (a <= 0.004 || r <= 0) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${rgb},${0.7 * a})`)
  g.addColorStop(0.36, `rgba(${rgb},${0.22 * a})`)
  g.addColorStop(0.68, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

function rounded(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

// Rectangle touché par le dessin (pour n'effacer que lui à l'image suivante).
export function bounds(p: Pose): [number, number, number, number] {
  const cy = p.y - p.R * p.sy
  const r = p.R * Math.max(2.4 * p.haloScale, 2.6 * p.ring, 1.4 * Math.max(p.sx, p.sy)) + 4
  let x0 = p.x - r
  let y0 = cy - r - (p.zzz !== null ? 2.2 * p.R : 0)
  let x1 = p.x + r + (p.zzz !== null ? 1.6 * p.R : 0)
  let y1 = cy + r
  for (const e of p.trail) {
    x0 = Math.min(x0, e.x - p.R - 2)
    x1 = Math.max(x1, e.x + p.R + 2)
    y0 = Math.min(y0, e.y - 2 * p.R - 2)
    y1 = Math.max(y1, e.y + 2)
  }
  return [Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0) + 1, Math.ceil(y1 - y0) + 1]
}

export function draw(ctx: CanvasRenderingContext2D, p: Pose, pal: Palette): void {
  const R = p.R
  if (p.op <= 0.003) return
  const cx = p.x
  const cy = p.y - R * p.sy
  ctx.save()
  for (const e of p.trail) {
    ctx.globalAlpha = p.op * e.a
    ctx.fillStyle = pal.accent
    ctx.beginPath()
    ctx.arc(e.x, e.y - R * p.sy, R * e.s, 0, PI2)
    ctx.fill()
  }
  ctx.globalAlpha = p.op
  glow(ctx, cx, cy, R * 2.3 * p.haloScale, pal.rgb, p.halo)
  if (p.ringOp > 0.01) {
    ctx.globalAlpha = p.op * p.ringOp
    ctx.strokeStyle = pal.accent
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(cx, cy, R * p.ring, 0, PI2)
    ctx.stroke()
    ctx.globalAlpha = p.op
  }
  const rot = (p.rot * Math.PI) / 180
  ctx.save()
  ctx.translate(cx, cy)
  if (p.stretch) {
    ctx.rotate(p.stretch.a)
    ctx.scale(p.stretch.along, p.stretch.across)
    ctx.rotate(-p.stretch.a)
  }
  ctx.rotate(rot)
  ctx.scale(p.sx, p.sy)
  const g = ctx.createRadialGradient(-0.24 * R, -0.28 * R, 0, -0.24 * R, -0.28 * R, 1.78 * R)
  g.addColorStop(0, pal.c0)
  g.addColorStop(0.14, pal.c1)
  g.addColorStop(0.48, pal.c2)
  g.addColorStop(1, pal.c3)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, PI2)
  ctx.fill()
  ctx.restore()

  // Yeux : suivent le corps (échelle, inclinaison), forme toujours droite.
  const S = p.eyeScale
  const ew = 0.25 * R * S * (0.55 + 0.45 * p.sx)
  const eh = 0.4 * R * S * (0.55 + 0.45 * p.sy)
  const aArc = clamp(p.eyeArc, 0, 1)
  const aLine = clamp(p.eyeLine, 0, 1)
  const aOpen = clamp(1 - aArc - aLine, 0, 1)
  const lw = Math.max(1.1, 0.085 * R * Math.sqrt(S))
  ctx.fillStyle = INK
  ctx.strokeStyle = INK
  ctx.lineCap = 'round'
  ctx.lineWidth = lw
  for (const side of [-1, 1]) {
    const bx = side * 0.31 * R * p.sx
    const by = -0.04 * R * p.sy
    const ex = cx + Math.cos(rot) * bx - Math.sin(rot) * by + p.gx * 0.16 * R
    const ey = cy + Math.sin(rot) * bx + Math.cos(rot) * by + p.gy * 0.13 * R
    if (aOpen > 0.01) {
      ctx.globalAlpha = p.op * aOpen
      const h = Math.max(lw * 0.9, eh * clamp(p.eyeOpen, 0, 1))
      rounded(ctx, ex - ew / 2, ey - h / 2, ew, h, Math.min(ew, h) / 2)
      ctx.fill()
    }
    if (aArc > 0.01) {
      ctx.globalAlpha = p.op * aArc
      ctx.beginPath()
      ctx.arc(ex, ey + 0.08 * R, 0.13 * R * S, Math.PI * 1.15, Math.PI * 1.85)
      ctx.stroke()
    }
    if (aLine > 0.01) {
      ctx.globalAlpha = p.op * aLine
      ctx.beginPath()
      ctx.arc(ex, ey - 0.08 * R, 0.12 * R, Math.PI * 0.2, Math.PI * 0.8)
      ctx.stroke()
    }
  }

  // « z » du sommeil : un toutes les 1 500 ms, vie 2 600 ms.
  if (p.zzz !== null) {
    const t = p.zzz
    const k = R / 20
    for (let i = Math.max(0, Math.floor((t - 3600) / 1500)); ; i++) {
      const t0 = 1000 + i * 1500
      if (t0 > t) break
      const q = (t - t0) / 2600
      if (q > 1) continue
      const o = (q < 0.15 ? q / 0.15 : q > 0.6 ? 1 - (q - 0.6) / 0.4 : 1) * 0.85
      const s = (0.7 + 0.5 * q) * 0.55 * R * (i % 2 ? 0.8 : 1)
      ctx.globalAlpha = p.op * o
      ctx.fillStyle = Z_INK
      ctx.font = `600 ${s.toFixed(1)}px Satoshi, system-ui, sans-serif`
      ctx.fillText(
        'z',
        cx + 0.55 * R + 10 * k * q,
        cy - 0.75 * R * p.sy - 34 * k * (1 - (1 - q) ** 3)
      )
    }
  }
  ctx.restore()
}
