// Dessin d'une image du compagnon sur un canvas 2D.
// Port de drawCompanion (design/compagnon/companion.js L665–766), couleurs venues de la palette.

import { drawFx } from './fx'
import type { Figure, GrooveLook, GrooveNote, Palette } from './pose'
import { drawSkinBack, drawSkinFace, drawSkinFront, traceSkin } from './skins'
import type { SkinInk, SkinMotion } from './skins'
import { EASES } from './springs'
import { TUNING } from './tuning'

const PI2 = Math.PI * 2
const HATS: ReadonlySet<string> = new Set(['cap', 'nightcap', 'beret'])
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
  night: string // presque noir teinté (accessoires)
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
    night: css(mix(a, BLACK, 0.78)),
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

type Trace = (scale?: number) => void // contour du corps (skins.ts), centré sur l'origine

// Corps éclairé depuis le reflet (hx, hy).
function bodyFill(
  ctx: CanvasRenderingContext2D,
  trace: Trace,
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
  trace()
  ctx.fill()
}

// Matière bonbon : deux aplats francs, l'ombre en croissant en bas à droite.
function candyFill(
  ctx: CanvasRenderingContext2D,
  trace: Trace,
  R: number,
  _hx: number,
  _hy: number,
  c: Tints
): void {
  ctx.save()
  trace()
  ctx.fillStyle = c.c3
  ctx.fill()
  ctx.clip()
  ctx.fillStyle = c.c2
  ctx.translate(-0.16 * R, -0.2 * R)
  trace(1.02)
  ctx.fill()
  ctx.restore()
}

// Reflet du bonbon : une seule tache claire, bien nette.
function drawCandy(ctx: CanvasRenderingContext2D, R: number, sp: number, op: number): void {
  ctx.save()
  ctx.rotate(sp)
  ctx.globalAlpha = op
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.ellipse(-0.42 * R, -0.56 * R, 0.28 * R, 0.15 * R, -0.65, 0, PI2)
  ctx.fill()
  ctx.restore()
}

// Matière lumière : cœur blanc qui rayonne, contour doux.
function drawLight(ctx: CanvasRenderingContext2D, trace: Trace, R: number, op: number): void {
  const g = ctx.createRadialGradient(0, 0.05 * R, 0, 0, 0.05 * R, R)
  g.addColorStop(0, 'rgba(255,255,255,0.95)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.5)')
  g.addColorStop(0.85, 'rgba(255,255,255,0.05)')
  g.addColorStop(1, 'rgba(255,255,255,0.3)')
  ctx.globalAlpha = op
  ctx.fillStyle = g
  trace()
  ctx.fill()
}

// Matière de verre par-dessus la couleur : lumière qui traverse et ressort en bas, bord éclairé,
// reflet net en haut à gauche. sp : rotation du reflet (Réfléchit).
function drawGlass(
  ctx: CanvasRenderingContext2D,
  trace: Trace,
  R: number,
  sp: number,
  op: number,
  c: Tints
): void {
  ctx.save()
  // Tout reste dans la silhouette ; seule la lumière tourne.
  trace()
  ctx.clip()
  ctx.rotate(sp)
  // Lumière qui ressort à l'opposé du reflet
  const out = ctx.createRadialGradient(0.3 * R, 0.52 * R, 0, 0.3 * R, 0.52 * R, 0.75 * R)
  out.addColorStop(0, 'rgba(255,255,255,0.5)')
  out.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.globalAlpha = op
  ctx.fillStyle = out
  ctx.fillRect(-0.45 * R, -0.23 * R, 1.5 * R, 1.5 * R)
  // Bord : liseré clair, plus fort du côté de la lumière
  const lw = Math.max(1, 0.07 * R)
  const rim = ctx.createLinearGradient(-0.7 * R, -0.7 * R, 0.7 * R, 0.7 * R)
  rim.addColorStop(0, 'rgba(255,255,255,0.75)')
  rim.addColorStop(0.45, 'rgba(255,255,255,0.05)')
  rim.addColorStop(1, 'rgba(255,255,255,0.45)')
  ctx.strokeStyle = rim
  ctx.lineWidth = 2 * lw // la moitié du dehors est coupée
  ctx.stroke()
  // Reflet net et son éclat
  ctx.fillStyle = c.c0
  ctx.globalAlpha = op * 0.9
  ctx.beginPath()
  ctx.ellipse(-0.44 * R, -0.6 * R, 0.23 * R, 0.1 * R, -0.65, 0, PI2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(-0.72 * R, -0.28 * R, 0.05 * R, 0, PI2)
  ctx.fill()
  ctx.restore()
}

// Posé sur sa fenêtre : ombre de contact et lueur sous lui. Plus il est haut, plus elles s'effacent.
function drawGround(ctx: CanvasRenderingContext2D, figure: Figure, R: number, rgb: string): void {
  const p = figure.pose
  if (figure.ground === undefined) return
  const k = clamp(1 - (figure.ground - p.y) / (TUNING.ground.fade * R), 0, 1)
  if (k <= 0.01) return
  const disc = (rx: number, ry: number, color: string, a: number): void => {
    ctx.save()
    ctx.translate(p.x, figure.ground ?? 0)
    ctx.scale(rx, ry)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, `rgba(${color},${a})`)
    g.addColorStop(0.45, `rgba(${color},${a * 0.55})`)
    g.addColorStop(1, `rgba(${color},0)`)
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  const wide = (0.6 + 0.4 * k) * p.sx * R
  disc(1.75 * wide, 0.42 * R, rgb, TUNING.ground.glow * k)
  disc(0.95 * wide, 0.2 * R, BLACK.join(','), TUNING.ground.dark * k)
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
  ink: string,
  cheek: string
): void {
  const p = figure.pose
  const plain = figure.material === 'classic' || figure.skin === 'robot' // yeux d'avant : plus petits, sans point ni joues
  const lens = figure.outfit?.kind === 'lens' ? clamp(figure.outfit.on, 0, 1) : 0
  // Point de lumière : clair sur des yeux sombres, sombre sur des yeux blancs (accent foncé).
  const [r, g, b] = parseColor(ink)
  const glint = r + g + b > 382 ? cheek : css(WHITE)
  const gx = p.gx * 0.16 * R
  const gy = p.gy * 0.13 * R
  const aArc = clamp(p.eyeArc, 0, 1)
  const aLine = clamp(p.eyeLine, 0, 1)
  const aCross = clamp(p.eyeCross, 0, 1)
  const aOpen = clamp(1 - aArc - aLine - aCross, 0, 1)
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  for (const side of [-1, 1]) {
    // Loupe devant l'œil droit : il paraît plus gros.
    const S = p.eyeScale * (side > 0 ? 1 + 0.3 * lens : 1)
    const ew = (plain ? 0.25 : 0.28) * R * S * (0.55 + 0.45 * p.sx)
    const eh = (plain ? 0.4 : 0.47) * R * S * (0.55 + 0.45 * p.sy)
    const lw = Math.max(1.1, 0.085 * R * Math.sqrt(S))
    ctx.fillStyle = ink
    ctx.lineWidth = lw
    let ex = side * (plain ? 0.31 : 0.33) * R * p.sx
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
    // Joues : elles rosissent quand il est content
    if (aArc > 0.01 && !plain) {
      ctx.globalAlpha = p.op * aArc * 0.4
      ctx.fillStyle = cheek
      ctx.beginPath()
      ctx.ellipse(cx + ex * 1.6 + gx / 2, cy + ey + 0.27 * R + gy / 2, 0.17 * R, 0.1 * R, 0, 0, PI2)
      ctx.fill()
      ctx.fillStyle = ink
    }
    ex += cx + gx
    ey += cy + gy
    if (aOpen > 0.01) {
      ctx.globalAlpha = p.op * aOpen
      const h = Math.max(lw * 0.9, eh * clamp(p.eyeOpen, 0, 1))
      ctx.beginPath()
      ctx.roundRect(ex - ew / 2, ey - h / 2, ew, h, Math.min(ew, h) / 2)
      ctx.fill()
      if (h > 0.6 * eh && !plain) {
        ctx.fillStyle = glint
        ctx.beginPath()
        ctx.arc(ex - 0.12 * ew, ey - 0.24 * h, 0.23 * ew, 0, PI2)
        ctx.fill()
      }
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
    ctx.globalAlpha = op * ring * (0.16 + 0.7 * v)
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

// Accessoire (outfit.ts), dans le repère du corps comme le casque. on < 1 : il descend d'en haut.
function drawOutfit(
  ctx: CanvasRenderingContext2D,
  outfit: NonNullable<Figure['outfit']>,
  R: number,
  op: number,
  col: Tints,
  trim: string // pompon, gland
): void {
  const { kind, on } = outfit
  ctx.save()
  ctx.translate(0, -(1 - on) * TUNING.outfit.drop * R)
  ctx.globalAlpha = op * clamp(on * 1.6, 0, 1)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (kind === 'cap') drawCap(ctx, R, col, trim)
  else if (kind === 'nightcap') drawNightcap(ctx, R, col, trim)
  else if (kind === 'lens') drawLens(ctx, R, col)
  else if (kind === 'glasses') drawGlasses(ctx, R, col)
  else drawBeret(ctx, R, col)
  ctx.restore()
}

// Toque de diplômé : calotte, plateau en losange, gland qui pend à droite.
function drawCap(ctx: CanvasRenderingContext2D, R: number, col: Tints, trim: string): void {
  const top = -1.08 * R
  ctx.fillStyle = col.night
  ctx.beginPath()
  ctx.moveTo(-0.62 * R, top)
  ctx.lineTo(-0.72 * R, -0.6 * R)
  ctx.quadraticCurveTo(0, -0.34 * R, 0.72 * R, -0.6 * R)
  ctx.lineTo(0.62 * R, top)
  ctx.fill()
  ctx.fillStyle = col.deep
  ctx.strokeStyle = col.c1
  ctx.lineWidth = Math.max(0.6, 0.03 * R)
  ctx.beginPath()
  ctx.moveTo(-1.15 * R, top)
  ctx.lineTo(0, top - 0.36 * R)
  ctx.lineTo(1.15 * R, top)
  ctx.lineTo(0, top + 0.36 * R)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = trim
  ctx.lineWidth = Math.max(1, 0.07 * R)
  ctx.beginPath()
  ctx.moveTo(0, top)
  ctx.lineTo(0.86 * R, top + 0.1 * R)
  ctx.lineTo(0.86 * R, top + 0.46 * R)
  ctx.stroke()
  ctx.fillStyle = trim
  ctx.beginPath()
  ctx.ellipse(0.86 * R, top + 0.56 * R, 0.09 * R, 0.15 * R, 0, 0, PI2)
  ctx.fill()
}

// Bonnet de nuit : pointe qui retombe à gauche (les « z » montent à droite), revers, pompon.
function drawNightcap(ctx: CanvasRenderingContext2D, R: number, col: Tints, trim: string): void {
  ctx.translate(0, 0.14 * R)
  ctx.fillStyle = col.c3
  ctx.beginPath()
  ctx.moveTo(0.78 * R, -0.62 * R)
  ctx.bezierCurveTo(0.62 * R, -1.6 * R, -0.75 * R, -1.85 * R, -1.32 * R, -0.72 * R)
  ctx.bezierCurveTo(-1.05 * R, -1.05 * R, -0.85 * R, -1 * R, -0.78 * R, -0.62 * R)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = col.c1
  ctx.lineWidth = 0.26 * R
  ctx.beginPath()
  ctx.moveTo(-0.76 * R, -0.62 * R)
  ctx.quadraticCurveTo(0, -0.94 * R, 0.76 * R, -0.62 * R)
  ctx.stroke()
  ctx.fillStyle = trim
  ctx.beginPath()
  ctx.arc(-1.32 * R, -0.62 * R, 0.19 * R, 0, PI2)
  ctx.fill()
}

// Loupe tenue devant l'œil droit.
function drawGlasses(ctx: CanvasRenderingContext2D, R: number, col: Tints): void {
  const y = -0.03 * R
  const r = 0.31 * R
  ctx.strokeStyle = col.night
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = Math.max(1.2, 0.08 * R)
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(side * 0.37 * R, y, r, 0, PI2)
    ctx.fill()
    ctx.stroke()
    // Branche
    ctx.beginPath()
    ctx.moveTo(side * 0.68 * R, y - 0.04 * R)
    ctx.lineTo(side * 0.96 * R, y - 0.14 * R)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(0, y, 0.09 * R, Math.PI * 1.1, Math.PI * 1.9)
  ctx.stroke()
}

function drawBeret(ctx: CanvasRenderingContext2D, R: number, col: Tints): void {
  ctx.rotate(-0.16)
  ctx.translate(0, 0.14 * R)
  ctx.fillStyle = col.deep
  ctx.beginPath()
  ctx.ellipse(-0.1 * R, -0.98 * R, 0.98 * R, 0.36 * R, 0, 0, PI2)
  ctx.fill()
  ctx.strokeStyle = col.night
  ctx.lineWidth = Math.max(1.2, 0.13 * R)
  ctx.beginPath()
  ctx.moveTo(-0.62 * R, -0.72 * R)
  ctx.quadraticCurveTo(0, -0.9 * R, 0.62 * R, -0.72 * R)
  ctx.moveTo(-0.08 * R, -1.32 * R)
  ctx.lineTo(0, -1.5 * R)
  ctx.stroke()
  // Reflet de la feutrine
  ctx.strokeStyle = col.c2
  ctx.lineWidth = Math.max(1, 0.07 * R)
  ctx.beginPath()
  ctx.ellipse(-0.1 * R, -0.98 * R, 0.76 * R, 0.22 * R, 0, Math.PI * 1.12, Math.PI * 1.5)
  ctx.stroke()
}

function drawLens(ctx: CanvasRenderingContext2D, R: number, col: Tints): void {
  const x = 0.36 * R
  const y = -0.04 * R
  const r = 0.46 * R
  ctx.strokeStyle = col.night
  ctx.lineWidth = Math.max(1.6, 0.17 * R)
  ctx.beginPath()
  ctx.moveTo(x + 0.74 * r, y + 0.74 * r)
  ctx.lineTo(x + 1.75 * r, y + 1.75 * r)
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.2)'
  ctx.strokeStyle = col.deep
  ctx.lineWidth = Math.max(1.2, 0.1 * R)
  ctx.beginPath()
  ctx.arc(x, y, r, 0, PI2)
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = Math.max(0.8, 0.06 * R)
  ctx.beginPath()
  ctx.arc(x, y, 0.68 * r, Math.PI * 1.08, Math.PI * 1.42)
  ctx.stroke()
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

// Dessine une image : traînée, halo, sol, aura, anneau, corps, casque, étincelle, yeux, accessoire,
// « z », notes.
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
  const material = figure.material ?? 'glass'
  const skin = figure.skin ?? 'ball'
  const vs = figure.stretch
  const hat = figure.outfit && HATS.has(figure.outfit.kind) ? figure.outfit.on : 0
  const motion: SkinMotion = {
    t: figure.t ?? 0,
    // En retard sur l'inclinaison et sur la vitesse
    lean: clamp(-p.rot * 0.012 - (vs ? (vs.along - 1) * Math.cos(vs.angle) * 1.6 : 0), -0.4, 0.4),
    tuck: clamp(Math.max(hat, figure.groove?.phones ?? 0), 0, 1)
  }
  const trace: Trace = (scale = 1) => traceSkin(ctx, skin, R * scale, motion)
  const inks = (c: Tints): SkinInk => ({
    light: c.c1,
    dark: c.c3,
    night: c.night,
    ink: palette.eyes,
    blush: palette.error,
    lamp: palette.warn
  })
  const body = (hx: number, hy: number, c: Tints): void => {
    drawSkinBack(ctx, skin, R, motion, inks(c))
    if (material === 'candy') candyFill(ctx, trace, R, hx, hy, c)
    else bodyFill(ctx, trace, R, hx, hy, c)
  }
  if (material !== 'classic') drawGround(ctx, figure, R, col.rgb)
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
  // Repère du corps : origine au centre, étiré par la vitesse, penché, écrasé.
  const enter = (): void => {
    ctx.save()
    ctx.translate(cx, cy)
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
  }
  enter()
  const sp = (p.spin * Math.PI) / 180
  const cs = Math.cos(sp)
  const sn = Math.sin(sp)
  const hx = cs * (-0.24 * R) - sn * (-0.28 * R)
  const hy = sn * (-0.24 * R) + cs * (-0.28 * R)
  body(hx, hy, col)
  if (tw > 0) {
    ctx.globalAlpha = p.op * tw
    body(hx, hy, tints(palette.warn))
  }
  if (te > 0) {
    ctx.globalAlpha = p.op * te
    body(hx, hy, tints(palette.error))
  }
  if (material === 'glass') drawGlass(ctx, trace, R, sp, p.op, col)
  else if (material === 'light') drawLight(ctx, trace, R, p.op)
  else if (material === 'candy') drawCandy(ctx, R, sp, p.op)
  ctx.globalAlpha = p.op
  drawSkinFront(ctx, skin, R, p.op, motion, inks(col))
  if (gl) drawPhones(ctx, gl, R, p.op, col, palette.eyes)
  ctx.restore()
  ctx.globalAlpha = p.op
  if (p.spark > 0.01) drawSpark(ctx, figure, cx, cy, R, sp, col, palette.accent)
  // Robot : yeux allumés sur son écran sombre.
  drawEyes(ctx, figure, cx, cy, R, rot, skin === 'robot' ? col.c1 : palette.eyes, palette.error)
  if (skin !== 'ball') {
    enter()
    drawSkinFace(ctx, skin, R, p.op, p.gx * 0.16, p.gy * 0.13, inks(col))
    ctx.restore()
  }
  if (figure.outfit) {
    enter()
    drawOutfit(ctx, figure.outfit, R, p.op, col, palette.warn)
    ctx.restore()
  }
  if (figure.fx) drawFx(ctx, figure.fx.kind, figure.fx.t, cx, cy, R, p.op, palette)
  drawZzz(ctx, figure, cx, cy, R, palette.z, font)
  if (figure.listening !== undefined)
    drawListening(ctx, cx, cy, R, p.op, figure.listening, palette.accent)
  if (gl) drawNotes(ctx, gl.notes, p.op, palette.accent, palette.eyes, font)
  ctx.restore()
}
