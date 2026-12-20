// Corps du compagnon : où il est et comment il bouge (posé, saut, vol, chute, attrapé, fondu).
// Physique de la spec (design/compagnon/SPEC.md, planche companion.js) ; aucune dépendance au DOM,
// testé (body.test.ts). Position = bas-centre du corps, px de l'écran. Temps en secondes.
import type { CompanionWorld, Platform } from '../../shared/companion'

export type Mode = 'rest' | 'jump' | 'fly' | 'air' | 'held' | 'fade'
export interface Anchor {
  id: number // fenêtre
  dx: number // depuis son bord gauche
}
export type BodyEvent = 'lost' | 'land' | 'impact'

export interface Body {
  x: number
  y: number
  vx: number
  vy: number
  mode: Mode
  anchor: Anchor | null // posé sur une fenêtre ; null : sur le sol
  target: Anchor | null // saut, vol ou fondu en cours vers cette fenêtre (null : le sol)
  from: [number, number]
  t: number
  dur: number
  sx: number // déformation (ressorts)
  sy: number
  vsx: number
  vsy: number
  rot: number // degrés
  vr: number
  op: number
}

const GRAVITY = 2600
const BOUNCE = 0.3
const JUMP_MAX = 600 // au-delà, il vole
const ANTICIPATION = 0.14
const TAKEOFF = 0.22
const FADE = 0.15

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

export function newBody(x: number, y: number): Body {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    mode: 'air',
    anchor: null,
    target: null,
    from: [x, y],
    t: 0,
    dur: 0,
    sx: 1,
    sy: 1,
    vsx: 0,
    vsy: 0,
    rot: 0,
    vr: 0,
    op: 1
  }
}

// Point où il se pose sur cette fenêtre : dans le segment visible le plus proche de son ancre.
export function anchorPoint(world: CompanionWorld, a: Anchor, R: number): [number, number] | null {
  let best: [number, number] | null = null
  let gap = Infinity
  for (const p of world.platforms) {
    if (p.id !== a.id) continue
    const x = clamp(p.left + a.dx, p.x0 + R, p.x1 - R)
    const d = Math.abs(x - (p.left + a.dx))
    if (d < gap) {
      gap = d
      best = [x, p.y]
    }
  }
  return best
}

const pointOf = (world: CompanionWorld, a: Anchor | null, R: number): [number, number] | null =>
  a ? anchorPoint(world, a, R) : null

// Fenêtre active : segment visible le plus proche de lui, au point le plus proche.
export function fgTarget(world: CompanionWorld, x: number, R: number): Anchor | null {
  let best: Anchor | null = null
  let gap = Infinity
  for (const p of world.platforms) {
    if (p.id !== world.fg) continue
    const px = clamp(x, p.x0 + R, p.x1 - R)
    if (Math.abs(px - x) < gap) {
      gap = Math.abs(px - x)
      best = { id: p.id, dx: px - p.left }
    }
  }
  return best
}

// Première surface traversée en tombant de y0 à y1 à l'abscisse x ; le sol sinon.
export function landing(
  world: CompanionWorld,
  x: number,
  y0: number,
  y1: number
): { platform: Platform | null; y: number } | null {
  let best: Platform | null = null
  for (const p of world.platforms) {
    if (x < p.x0 || x > p.x1 || p.y < y0 || p.y > y1) continue
    if (!best || p.y < best.y) best = p
  }
  if (best) return { platform: best, y: best.y }
  return y1 >= world.floor ? { platform: null, y: world.floor } : null
}

// Démarre un déplacement vers une fenêtre (null : le sol).
export function go(b: Body, world: CompanionWorld, to: Anchor, R: number, reduced: boolean): void {
  const p = anchorPoint(world, to, R)
  if (!p) return
  const d = Math.hypot(p[0] - b.x, p[1] - b.y)
  b.target = to
  b.from = [b.x, b.y]
  b.t = 0
  if (reduced) {
    b.mode = 'fade'
    b.dur = 3 * FADE
  } else if (d < JUMP_MAX) {
    b.mode = 'jump'
    b.dur = clamp(0.25 + d / 1500, 0.4, 0.75)
  } else {
    b.mode = 'fly'
    b.dur = clamp(0.4 + (1.6 * d) / 1000, 0.7, 1.4)
  }
}

export function grab(b: Body): void {
  b.mode = 'held'
  b.anchor = null
  b.target = null
}

export function release(b: Body, world: CompanionWorld, reduced: boolean): void {
  if (!reduced) {
    b.mode = 'air'
    return
  }
  const below = landing(world, b.x, b.y - 1, Infinity)
  b.target = below?.platform ? { id: below.platform.id, dx: b.x - below.platform.left } : null
  b.from = [b.x, below?.y ?? world.floor]
  b.mode = 'fade'
  b.t = 0
  b.dur = 3 * FADE
}

const ease = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)

function settle(b: Body, a: Anchor | null, y: number): void {
  b.mode = 'rest'
  b.anchor = a
  b.target = null
  b.y = y
  b.vx = 0
  b.vy = 0
}

// Un pas de simulation. cursor : point tenu (attrapé). Renvoie un événement à jouer (émotion).
export function step(
  b: Body,
  world: CompanionWorld,
  dt: number,
  R: number,
  reduced: boolean,
  cursor: [number, number]
): BodyEvent | null {
  let event: BodyEvent | null = null
  const n = Math.max(1, Math.ceil(dt / 0.004))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    const e = sub(b, world, h, R, reduced, cursor)
    if (e && !event) event = e
  }
  return event
}

function sub(
  b: Body,
  world: CompanionWorld,
  h: number,
  R: number,
  reduced: boolean,
  cursor: [number, number]
): BodyEvent | null {
  let event: BodyEvent | null = null
  let tsx = 1
  let tsy = 1
  let trot = 0
  if (b.mode === 'rest') {
    if (b.anchor) {
      const p = anchorPoint(world, b.anchor, R)
      if (!p) {
        b.mode = 'air'
        b.anchor = null
        event = 'lost'
      } else {
        b.vx += (180 * (p[0] - b.x) - 12 * b.vx) * h
        b.x += b.vx * h
        if (reduced) b.x = p[0]
        b.y = p[1]
        const lag = p[0] - b.x
        trot = reduced ? 0 : clamp(-lag * 0.9, -22, 22)
        tsx = reduced ? 1 : 1 + Math.min(0.12, Math.abs(lag) * 0.004)
        tsy = 1 / tsx
      }
    } else {
      b.x = clamp(b.x, R, world.width - R)
      if (b.y < world.floor - 1) b.mode = 'air'
      else b.y = world.floor
    }
  } else if (b.mode === 'jump' || b.mode === 'fly') {
    const lead = b.mode === 'jump' ? ANTICIPATION : TAKEOFF
    const p = pointOf(world, b.target, R)
    if (!p) {
      b.mode = 'air'
      b.target = null
      b.vx = 0
      b.vy = 0
      return 'lost'
    }
    b.t += h
    if (b.t < lead) {
      tsx = 1.18
      tsy = 0.78 // anticipation : il se ramasse
    } else {
      const u = clamp((b.t - lead) / b.dur, 0, 1)
      const [x0, y0] = b.from
      const dx = p[0] - x0
      const dy = p[1] - y0
      let nx: number
      let ny: number
      if (b.mode === 'jump') {
        const arc = 60 + Math.min(100, Math.abs(dy) * 0.2)
        nx = x0 + dx * u
        ny = y0 + dy * u - 4 * arc * u * (1 - u)
      } else {
        // Vol : Bézier cubique, H = max(80, |Δy| + 0,05 |Δx|) (règle de la planche)
        const H = Math.max(80, Math.abs(dy) + 0.05 * Math.abs(dx))
        const q = ease(u)
        const v = 1 - q
        const c1: [number, number] = [0.1 * dx, -H]
        const c2: [number, number] = [0.75 * dx, dy - 0.45 * H]
        nx = x0 + 3 * v * v * q * c1[0] + 3 * v * q * q * c2[0] + q * q * q * dx
        ny = y0 + 3 * v * v * q * c1[1] + 3 * v * q * q * c2[1] + q * q * q * dy
      }
      b.vx = (nx - b.x) / h
      b.vy = (ny - b.y) / h
      b.x = nx
      b.y = ny
      trot = b.mode === 'jump' ? clamp(b.vx / 60, -10, 10) : 0
      if (u >= 1) {
        settle(b, b.target, p[1])
        b.sy = 0.74
        b.sx = 1.24
        event = 'land'
      }
    }
  } else if (b.mode === 'air') {
    b.vy += GRAVITY * h
    const y0 = b.y
    b.x += b.vx * h
    b.y += b.vy * h
    if (b.x < R) {
      b.x = R
      b.vx = Math.abs(b.vx) * 0.4
    }
    if (b.x > world.width - R) {
      b.x = world.width - R
      b.vx = -Math.abs(b.vx) * 0.4
    }
    if (b.y < 2 * R) {
      b.y = 2 * R
      b.vy = Math.abs(b.vy) * BOUNCE
    }
    if (b.vy > 0) {
      const hit = landing(world, b.x, y0, b.y)
      if (hit) {
        const v = b.vy
        const amt = Math.min(0.3, v / 2500)
        b.y = hit.y
        b.vx *= 0.6
        b.sy = 1 - amt
        b.sx = 1 + amt * 0.9
        if (v > 160) {
          b.vy = -v * BOUNCE
          event = 'impact'
        } else {
          const a = hit.platform ? { id: hit.platform.id, dx: b.x - hit.platform.left } : null
          settle(b, a, hit.y)
          event = 'land'
        }
      }
    }
  } else if (b.mode === 'held') {
    const tx = cursor[0]
    const ty = cursor[1] + 1.95 * R // pris par le haut : le corps pend sous le curseur
    if (reduced) {
      b.vx = (tx - b.x) / h
      b.vy = (ty - b.y) / h
      b.x = tx
      b.y = ty
    } else {
      b.vx += (260 * (tx - b.x) - 18 * b.vx) * h
      b.vy += (260 * (ty - b.y) - 18 * b.vy) * h
      b.x += b.vx * h
      b.y += b.vy * h
      tsx = 0.94
      tsy = 1.08
      trot = clamp((tx - b.x) * 0.8, -25, 25)
    }
  } else {
    // Fondu (mouvement réduit) : disparaît, change de place, réapparaît.
    b.t += h
    const before = b.t < FADE
    b.op = before ? 1 - b.t / FADE : b.t < 2 * FADE ? 0 : clamp((b.t - 2 * FADE) / FADE, 0, 1)
    if (!before) {
      const p = pointOf(world, b.target, R) ?? [clamp(b.from[0], R, world.width - R), world.floor]
      b.x = p[0]
      b.y = b.target ? p[1] : b.from[1]
    }
    if (b.t >= b.dur) {
      b.op = 1
      settle(b, b.target, b.y)
      event = 'land'
    }
  }
  if (reduced) {
    b.sx = 1
    b.sy = 1
    b.rot = 0
    return event
  }
  b.vsx += (400 * (tsx - b.sx) - 22 * b.vsx) * h
  b.sx += b.vsx * h
  b.vsy += (400 * (tsy - b.sy) - 22 * b.vsy) * h
  b.sy += b.vsy * h
  b.vr += (300 * (trot - b.rot) - 20 * b.vr) * h
  b.rot += b.vr * h
  return event
}
