// Physique pure du compagnon : chute, rebond, atterrissage, saut, vol, ressort d'accrochage, lancer.
// Position = point de contact (milieu du bas du corps), en pixels Electron de l'écran virtuel.

import type { Platform } from '../../shared/api'
import { bez3, stepSpring, type Point, type SpringState } from './springs'
import { TUNING } from './tuning'

const { fall, jump, flight, anchor, grab } = TUNING

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

export interface Motion {
  x: number
  y: number
  vx: number
  vy: number
}

export interface Landing {
  platform: Platform
  speed: number // vitesse verticale à l'impact, px/s
}

// Plateforme dont le haut est traversé vers le bas pendant ce pas : la plus haute.
export function crossedPlatform(
  platforms: readonly Platform[],
  x: number,
  prevY: number,
  y: number
): Platform | null {
  let best: Platform | null = null
  for (const p of platforms) {
    if (x < p.x1 || x > p.x2) continue
    if (prevY <= p.y && p.y <= y && (!best || p.y < best.y)) best = p
  }
  return best
}

// Première plateforme sous le point (pour le fondu du mouvement réduit).
export function platformBelow(
  platforms: readonly Platform[],
  x: number,
  y: number
): Platform | null {
  let best: Platform | null = null
  for (const p of platforms) {
    if (x < p.x1 || x > p.x2 || p.y < y - 1) continue
    if (!best || p.y < best.y) best = p
  }
  return best
}

// Un pas de chute libre : gravité, déplacement, atterrissage par le haut seulement. Mute m.
export function fallStep(m: Motion, dt: number, platforms: readonly Platform[]): Landing | null {
  if (!(dt > 0)) return null
  const n = Math.ceil(dt / fall.substep)
  const h = dt / n
  for (let i = 0; i < n; i++) {
    m.vy = Math.min(fall.maxSpeed, m.vy + fall.gravity * h)
    const prevY = m.y
    m.x += m.vx * h
    m.y += m.vy * h
    if (m.vy > 0) {
      const p = crossedPlatform(platforms, m.x, prevY, m.y)
      if (p) {
        m.y = p.y
        return { platform: p, speed: m.vy }
      }
    }
  }
  return null
}

// Vitesse verticale après un contact : rebond amorti, 0 s'il s'arrête (jamais en mouvement réduit).
export function bounceSpeed(speed: number, reduced: boolean): number {
  if (reduced || speed <= fall.bounceMinSpeed) return 0
  return -speed * fall.bounce
}

// Écrasement à l'impact, 0 à impactMax.
export function impactSquash(speed: number): number {
  return Math.min(fall.impactMax, Math.max(0, speed) / fall.impactSpeed)
}

// Glissade au sol : la vitesse diminue du frottement, 0 en dessous du seuil.
export function slideStep(v: number, dt: number): number {
  const next = Math.abs(v) - fall.groundFriction * dt
  return next <= fall.slideMinSpeed ? 0 : Math.sign(v) * next
}

// Saut balistique : monte jusqu'à l'apex puis retombe sur la cible.
export interface JumpPlan {
  duration: number // s, en l'air
  vy0: number // px/s, vitesse de départ (négative)
  y0: number
  ty0: number // hauteur de la cible au départ (la cible peut bouger ensuite)
  apex: number // y le plus haut
}

// null : cible trop haute pour un arc de jump.maxHeight, il faut voler.
export function planJump(from: Point, to: Point): JumpPlan | null {
  const top = Math.min(from.y, to.y)
  const wish = top - (jump.apex + jump.apexPerPx * Math.abs(to.x - from.x))
  const apex = Math.max(wish, from.y - jump.maxHeight)
  if (apex > top - jump.apexMin) return null
  const g = fall.gravity
  const up = Math.sqrt((2 * (from.y - apex)) / g)
  const down = Math.sqrt((2 * (to.y - apex)) / g)
  return { duration: up + down, vy0: -g * up, y0: from.y, ty0: to.y, apex }
}

// Position t secondes après le décollage ; to = cible actuelle (suivie si elle bouge).
export function jumpPoint(plan: JumpPlan, from: Point, to: Point, t: number): Point {
  const u = clamp(t / plan.duration, 0, 1)
  const tt = Math.min(t, plan.duration)
  const y = plan.y0 + plan.vy0 * tt + (fall.gravity * tt * tt) / 2 + (to.y - plan.ty0) * u
  return { x: from.x + (to.x - from.x) * u, y }
}

// Trajectoire de vol : Bézier cubique, H = max(80, |Δy| + 0,05 |Δx|) (companion.js flightPath).
export interface FlightPath {
  p1: Point
  p2: Point
  p3: Point
}

export function flightPath(dx: number, dy: number): FlightPath {
  const h = Math.max(flight.arcMin, Math.abs(dy) + flight.arcPerDx * Math.abs(dx))
  return {
    p1: { x: 0.1 * dx, y: -h },
    p2: { x: 0.75 * dx, y: dy - 0.45 * h },
    p3: { x: dx, y: dy }
  }
}

// Durée du vol en secondes : longueur de la courbe à flight.speed, bornée.
export function flightDuration(from: Point, to: Point): number {
  const path = flightPath(to.x - from.x, to.y - from.y)
  let length = 0
  let prev: Point = { x: 0, y: 0 }
  for (let i = 1; i <= flight.lengthSteps; i++) {
    const q = bez3(path.p1, path.p2, path.p3, i / flight.lengthSteps)
    length += Math.hypot(q.x - prev.x, q.y - prev.y)
    prev = q
  }
  return clamp(length / flight.speed, flight.minS, flight.maxS)
}

// Progression sur la courbe : sinus entrée-sortie, pic de vitesse π/2 × la moyenne.
export function flightEase(u: number): number {
  return (1 - Math.cos(Math.PI * clamp(u, 0, 1))) / 2
}

// Point du vol à la progression u (0..1), recalculé vers la cible actuelle.
export function flightPoint(from: Point, to: Point, u: number): Point {
  const path = flightPath(to.x - from.x, to.y - from.y)
  const q = bez3(path.p1, path.p2, path.p3, clamp(u, 0, 1))
  return { x: from.x + q.x, y: from.y + q.y }
}

// Ressort d'accrochage : x suit sa place sur la fenêtre (left + décalage) en traînant.
export function anchorStep(s: SpringState, target: number, dt: number, reduced: boolean): void {
  if (reduced) {
    s.x = target
    s.v = 0
    return
  }
  stepSpring(s, target, anchor.k, anchor.c, dt)
}

// Point d'arrivée sur un segment : au plus près de x, à distance des bords.
export function pointOn(p: Platform, x: number, diameter: number): number {
  const inset = Math.min(diameter * anchor.inset, (p.x2 - p.x1) / 2)
  return clamp(x, p.x1 + inset, p.x2 - inset)
}

// Vitesse du geste sur les gestureMs dernières ms (curseur supposé immobile depuis le dernier point).
export interface Sample {
  x: number
  y: number
  t: number // ms
}

export function gestureVelocity(
  samples: readonly Sample[],
  now: number
): { vx: number; vy: number } {
  const last = samples[samples.length - 1]
  if (!last) return { vx: 0, vy: 0 }
  // Relâché juste après le dernier mouvement : la mesure s'arrête à ce mouvement.
  const end = now - last.t <= grab.gestureGraceMs ? last.t : now
  const start = end - grab.gestureMs
  // Position au début de la fenêtre, interpolée entre deux points.
  let from: Point = { x: last.x, y: last.y }
  let t0 = last.t
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]
    if (!s) continue
    if (s.t <= start) {
      const next = samples[i + 1]
      if (next && next.t > s.t) {
        const u = (start - s.t) / (next.t - s.t)
        from = { x: s.x + (next.x - s.x) * u, y: s.y + (next.y - s.y) * u }
        t0 = start
      } else {
        from = { x: s.x, y: s.y }
        t0 = s.t
      }
      break
    }
    from = { x: s.x, y: s.y }
    t0 = s.t
  }
  const span = (end - t0) / 1000
  if (span <= 0.004) return { vx: 0, vy: 0 }
  let vx = (last.x - from.x) / span
  let vy = (last.y - from.y) / span
  const speed = Math.hypot(vx, vy)
  if (speed > grab.throwMax) {
    vx = (vx / speed) * grab.throwMax
    vy = (vy / speed) * grab.throwMax
  }
  return { vx, vy }
}
