// Dessin d'une image du compagnon sur un canvas 2D.
// Port de drawCompanion (design/compagnon/companion.js L665–766), couleurs venues de la palette.

import type { Figure, GrooveLook, GrooveNote, Palette } from './pose'
import { EASES } from './springs'
import { TUNING } from './tuning'

const PI2 = Math.PI * 2
const G = TUNING.groove
type Rgb = readonly [number, number, number]

// Cibles de mélange des teintes (ce ne sont pas des couleurs d'interface).
const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

interface Tints {
  c0: string // point le plus clair du reflet
  c1: string
  c2: string // la couleur elle-même
  c3: string // bord assombri
  deep: string // teinte sombre (coussinets du casque)
  rgb: string // « r,g,b » pour les dégradés transparents
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

// Lit « #rgb », « #rrggbb », « rgb(…) » ou « rgba(…) » (getComputedStyle renvoie souvent rgb()).
function parseColor(c: string): Rgb {
  const s = c.trim()
  if (s.startsWith('#')) {
    let h = s.slice(1)
    if (h.length === 3 || h.length === 4) {
      h = h
        .slice(0, 3)
        .split('')
        .map((x) => x + x)
        .join('')
    }
    const n = parseInt(h.slice(0, 6), 16)
    if (Number.isNaN(n)) return BLACK
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const m = s.match(/-?[\d.]+%?/g)
  if (!m || m.length < 3) return BLACK
  const ch = (v: string): number => {
    const n = parseFloat(v)
    return clamp(Math.round(v.endsWith('%') ? n * 2.55 : n), 0, 255)
  }
  return [ch(m[0] ?? '0'), ch(m[1] ?? '0'), ch(m[2] ?? '0')]
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t)
]
const css = (c: Rgb): string => `rgb(${c[0]},${c[1]},${c[2]})`

// Teintes du corps dérivées d'une couleur, gardées en cache.
const TINTS = new Map<string, Tints>()
function tints(color: string): Tints {
  const hit = TINTS.get(color)
  if (hit) return hit
  const a = parseColor(color)
  const t: Tints = {
    c0: css(mix(a, WHITE, 1)),
    c1: css(mix(a, WHITE, 0.65)),
    c2: css(a),
    c3: css(mix(a, BLACK, 0.28)),
    deep: css(mix(a, BLACK, 0.55)),
    rgb: a.join(',')
  }
  TINTS.set(color, t)
  return t
}

// Halo : dégradé radial qui s'éteint aux deux tiers.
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

// Disque du corps éclairé depuis le reflet (hx, hy), centré sur l'origine.
function bodyFill(
  ctx: CanvasRenderingContext2D,
  R: number,
  hx: number,
  hy: number,
  c: Tints
): void {
  const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 1.78 * R)
  g.addColorStop(0, c.c0)
  g.addColorStop(0.14, c.c1)
  g.addColorStop(0.48, c.c2)
  g.addColorStop(1, c.c3)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, PI2)
  ctx.fill()
}

// Étincelle en orbite (Réfléchit) avec sa traînée.
function drawSpark(
  ctx: CanvasRenderingContext2D,
  figure: Figure,
  cx: number,
  cy: number,
  R: number,
  sp: number,
  col: Tints,
  accent: string
): void {
  const p = figure.pose
  const a0 = sp - Math.PI / 2
  const orb = 1.45 * R
  for (let i = 7; i >= 0; i--) {
    const a = a0 - i * 0.11
    ctx.globalAlpha = p.op * p.spark * (i === 0 ? 1 : 0.55 * (1 - i / 8))
    ctx.fillStyle = i === 0 ? col.c1 : accent
    const r = Math.max(0.8, 0.12 * R * (i === 0 ? 1 : 0.75 - i * 0.06))
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * orb, cy + Math.sin(a) * orb, r, 0, PI2)
    ctx.fill()
  }
  ctx.globalAlpha = p.op
}

// Yeux : leur position suit le corps (échelle, inclinaison), leur forme reste droite.
function drawEyes(
  ctx: CanvasRenderingContext2D,
  figure: Figure,
  cx: number,
  cy: number,
  R: number,
  rot: number,
  ink: string
): void {
  const p = figure.pose
  const S = p.eyeScale
  const ew = 0.25 * R * S * (0.55 + 0.45 * p.sx)
  const eh = 0.4 * R * S * (0.55 + 0.45 * p.sy)
  const gx = p.gx * 0.16 * R
  const gy = p.gy * 0.13 * R
  const aArc = clamp(p.eyeArc, 0, 1)
  const aLine = clamp(p.eyeLine, 0, 1)
  const aCross = clamp(p.eyeCross, 0, 1)
  const aOpen = clamp(1 - aArc - aLine - aCross, 0, 1)
  const lw = Math.max(1.1, 0.085 * R * Math.sqrt(S))
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  ctx.lineWidth = lw
  for (const side of [-1, 1]) {
    let ex = side * 0.31 * R * p.sx
    let ey = -0.04 * R * p.sy
    if (p.piv) {
      const oy = ey - R * p.sy
      const nx = Math.cos(rot) * ex - Math.sin(rot) * oy
      const ny = Math.sin(rot) * ex + Math.cos(rot) * oy
      ex = nx
      ey = ny + R * p.sy
    } else if (rot) {
      const nx = Math.cos(rot) * ex - Math.sin(rot) * ey
      const ny = Math.sin(rot) * ex + Math.cos(rot) * ey
      ex = nx
      ey = ny
    }
    ex += cx + gx
    ey += cy + gy
    if (aOpen > 0.01) {
      ctx.globalAlpha = p.op * aOpen
      const h = Math.max(lw * 0.9, eh * clamp(p.eyeOpen, 0, 1))
      ctx.beginPath()
      ctx.roundRect(ex - ew / 2, ey - h / 2, ew, h, Math.min(ew, h) / 2)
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
    if (aCross > 0.01) {
      ctx.globalAlpha = p.op * aCross
      const c = 0.12 * R
      ctx.beginPath()
      ctx.moveTo(ex - c, ey - c)
      ctx.lineTo(ex + c, ey + c)
      ctx.moveTo(ex + c, ey - c)
      ctx.lineTo(ex - c, ey + c)
      ctx.stroke()
    }
  }
}

// Petits « z » du sommeil : un toutes les 1 500 ms dès 1 000 ms, vie 2 600 ms.
function drawZzz(
  ctx: CanvasRenderingContext2D,
  figure: Figure,
  cx: number,
  cy: number,
  R: number,
  color: string,
  font: string
): void {
  const t = figure.zzz
  if (t === null || !Number.isFinite(t)) return
  const p = figure.pose
  const k = R / 20
  ctx.fillStyle = color
  for (let i = Math.max(0, Math.floor((t - 3600) / 1500)); ; i++) {
    const t0 = 1000 + i * 1500
    if (t0 > t) break
    const q = (t - t0) / 2600
    if (q > 1 || q < 0) continue
    const o = (q < 0.15 ? q / 0.15 : q > 0.6 ? 1 - (q - 0.6) / 0.4 : 1) * 0.85
    const s = (0.7 + 0.5 * q) * 0.55 * R * (i % 2 ? 0.8 : 1)
    ctx.globalAlpha = p.op * o
    ctx.font = `600 ${s.toFixed(1)}px ${font}`
    ctx.fillText('z', cx + 0.55 * R + 10 * k * q, cy - 0.75 * R * p.sy - 34 * k * EASES.out.f(q, 0))
  }
}

// Aura spectre (V5) : barres en miroir gauche/droite sur un cercle, graves en haut, tournée
// de spin, plus un anneau fin qui pulse avec la basse. Lumière additive.
function drawAura(
  ctx: CanvasRenderingContext2D,
  g: GrooveLook,
  cx: number,
  cy: number,
  R: number,
  op: number,
  accent: string
): void {
  const n = g.bands.length
  const ring = clamp(g.ring, 0, 1)
  if (!n || ring <= 0.004) return
  const r0 = G.auraRadius * R
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.translate(cx, cy)
  ctx.rotate(g.spin)
  ctx.strokeStyle = accent
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.2, G.barWidth * R)
  for (let i = 0; i < n; i++) {
    const v = clamp(g.bands[i] ?? 0, 0, 1)
    const r1 = r0 + (G.barMin + G.barGain * v) * R
    const a = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI // côté droit, du haut vers le bas
    const c = Math.cos(a)
    const s = Math.sin(a)
    ctx.globalAlpha = op * ring * (0.35 + 0.6 * v)
    ctx.beginPath()
    ctx.moveTo(c * r0, s * r0)
    ctx.lineTo(c * r1, s * r1)
    ctx.moveTo(-c * r0, s * r0) // miroir à gauche
    ctx.lineTo(-c * r1, s * r1)
    ctx.stroke()
  }
  const bass = clamp(g.bass, 0, 1)
  ctx.globalAlpha = op * ring * (0.25 + 0.5 * bass)
  ctx.lineWidth = Math.max(1, 0.045 * R)
  ctx.beginPath()
  ctx.arc(0, 0, r0 * (0.88 + 0.08 * bass), 0, PI2)
  ctx.stroke()
  ctx.restore()
}

// Casque (V5), dans le repère du corps (origine au centre, déjà penché et écrasé) :
// arceau au-dessus de la tête, deux écouteurs sur les côtés qui pulsent avec la basse.
// phones < 1 : il descend d'en haut en apparaissant.
function drawPhones(
  ctx: CanvasRenderingContext2D,
  g: GrooveLook,
  R: number,
  op: number,
  col: Tints,
  ink: string
): void {
  const ph = Math.min(g.phones, G.phonesMax)
  if (ph <= 0.002) return
  const shown = clamp(ph * 1.6, 0, 1)
  ctx.save()
  ctx.translate(0, -(1 - ph) * G.phonesDrop * R)
  ctx.globalAlpha = op * shown
  // Arceau : des écouteurs jusqu'au sommet, un peu au-dessus du corps.
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.6, 0.17 * R)
  ctx.beginPath()
  ctx.arc(0, 0, 1.1 * R, Math.PI + 0.42, PI2 - 0.42)
  ctx.stroke()
  const pulse = 1 + 0.06 * clamp(g.bass, 0, 1)
  const w = Math.max(4, 0.34 * R)
  const h = Math.max(7, 0.66 * R)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * 0.98 * R, 0.02 * R)
    ctx.scale(pulse, pulse)
    // Coussinet sombre, côté tête
    const pw = 0.65 * w
    const ph2 = 0.86 * h
    ctx.fillStyle = col.deep
    ctx.beginPath()
    ctx.roundRect(-side * 0.42 * w - pw / 2, -ph2 / 2, pw, ph2, pw / 2)
    ctx.fill()
    // Coque
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, w / 2)
    ctx.fill()
    // Petite lumière d'accent qui bat avec la basse
    ctx.globalAlpha = op * shown * (0.55 + 0.45 * clamp(g.bass, 0, 1))
    ctx.fillStyle = col.c2
    ctx.beginPath()
    ctx.arc(side * 0.04 * w, 0, Math.max(0.9, 0.2 * w), 0, PI2)
    ctx.fill()
    ctx.restore()
    ctx.globalAlpha = op * shown
  }
  ctx.restore()
}

// Notes ♪ ♫ (V5), coordonnées globales : accent, contour léger.
// Mode écoute : trois petites ondes « ))) » à droite du corps, plus vives quand le son monte.
function drawListening(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  op: number,
  level: number,
  accent: string
): void {
  const v = clamp(level, 0, 1)
  ctx.strokeStyle = accent
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.2, 0.08 * R)
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = op * clamp(0.25 + v * 1.6 - i * 0.3, 0.12, 0.9)
    ctx.beginPath()
    ctx.arc(cx + 0.95 * R, cy, (0.28 + i * 0.22) * R, -0.55, 0.55)
    ctx.stroke()
  }
  ctx.globalAlpha = op
}

function drawNotes(
  ctx: CanvasRenderingContext2D,
  notes: readonly GrooveNote[],
  op: number,
  accent: string,
  ink: string,
  font: string
): void {
  if (!notes.length) return
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  for (const n of notes) {
    if (n.a <= 0.01 || n.size <= 1) continue
    ctx.save()
    ctx.translate(n.x, n.y)
    ctx.rotate(n.rot)
    ctx.font = `700 ${n.size.toFixed(1)}px ${font}`
    ctx.lineWidth = Math.max(1, 0.09 * n.size)
    ctx.strokeStyle = ink
    ctx.globalAlpha = op * clamp(n.a, 0, 1) * 0.7
    ctx.strokeText(n.glyph, 0, 0)
    ctx.fillStyle = accent
    ctx.globalAlpha = op * clamp(n.a, 0, 1)
    ctx.fillText(n.glyph, 0, 0)
    ctx.restore()
  }
  ctx.restore()
}

// Dessine une image : traînée, halo, aura, anneau, corps, casque, étincelle, yeux, « z », notes.
// font = famille de police des « z » (la taille et la graisse sont fixées ici).
export function drawFigure(
  ctx: CanvasRenderingContext2D,
  figure: Figure,
  palette: Palette,
  font: string
): void {
  const p = figure.pose
  const R = figure.radius * p.sc
  if (p.op <= 0.003 || R <= 0.5) return
  const col = tints(palette.accent)
  const cx = p.x
  const cy = p.y - R * p.sy
  const tw = clamp(p.warn, 0, 1)
  const te = clamp(p.err, 0, 1)
  ctx.save()
  for (const e of figure.trail) {
    ctx.globalAlpha = p.op * e.a
    ctx.fillStyle = palette.accent
    ctx.beginPath()
    ctx.arc(e.x, e.y - R * e.sy, R * e.s, 0, PI2)
    ctx.fill()
  }
  ctx.globalAlpha = p.op
  const hr = R * 2.3 * p.haloScale
  glow(ctx, cx, cy, hr, col.rgb, p.halo * (1 - 0.75 * Math.max(tw, te)))
  if (tw > 0) glow(ctx, cx, cy, hr, tints(palette.warn).rgb, p.halo * tw)
  if (te > 0) glow(ctx, cx, cy, hr, tints(palette.error).rgb, p.halo * te)
  const gl = figure.groove
  if (gl) {
    drawAura(ctx, gl, cx, cy, R, p.op, palette.accent)
    ctx.globalAlpha = p.op
  }
  if (p.ringOp > 0.01) {
    ctx.globalAlpha = p.op * p.ringOp
    ctx.strokeStyle = palette.accent
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(cx, cy, R * p.ring, 0, PI2)
    ctx.stroke()
    ctx.globalAlpha = p.op
  }
  const rot = (p.rot * Math.PI) / 180
  ctx.save()
  ctx.translate(cx, cy)
  const vs = figure.stretch
  if (vs) {
    ctx.rotate(vs.angle)
    ctx.scale(vs.along, vs.across)
    ctx.rotate(-vs.angle)
  }
  if (p.piv) {
    ctx.translate(0, R * p.sy)
    ctx.rotate(rot)
    ctx.translate(0, -R * p.sy)
  } else ctx.rotate(rot)
  ctx.scale(p.sx, p.sy)
  const sp = (p.spin * Math.PI) / 180
  const cs = Math.cos(sp)
  const sn = Math.sin(sp)
  const hx = cs * (-0.24 * R) - sn * (-0.28 * R)
  const hy = sn * (-0.24 * R) + cs * (-0.28 * R)
  bodyFill(ctx, R, hx, hy, col)
  if (tw > 0) {
    ctx.globalAlpha = p.op * tw
    bodyFill(ctx, R, hx, hy, tints(palette.warn))
  }
  if (te > 0) {
    ctx.globalAlpha = p.op * te
    bodyFill(ctx, R, hx, hy, tints(palette.error))
  }
  if (gl) drawPhones(ctx, gl, R, p.op, col, palette.eyes)
  ctx.restore()
  ctx.globalAlpha = p.op
  if (p.spark > 0.01) drawSpark(ctx, figure, cx, cy, R, sp, col, palette.accent)
  drawEyes(ctx, figure, cx, cy, R, rot, palette.eyes)
  drawZzz(ctx, figure, cx, cy, R, palette.z, font)
  if (figure.listening !== undefined)
    drawListening(ctx, cx, cy, R, p.op, figure.listening, palette.accent)
  if (gl) drawNotes(ctx, gl.notes, p.op, palette.accent, palette.eyes, font)
  ctx.restore()
}
