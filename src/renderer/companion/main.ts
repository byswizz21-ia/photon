// Calque du compagnon (src/main/companion.ts) : une fenêtre transparente sur l'écran, qui laisse
// passer la souris sauf sur lui. Physique (body.ts) et dessin (draw.ts) image par image ; le
// processus principal n'envoie que le monde (plateformes), le thème et les ordres du menu.
// Images : 60/s en mouvement, 30/s au repos, 15/s endormi, aucune caché.
import type { CompanionLook, CompanionWorld } from '../../shared/companion'
import { clamp, fgTarget, go, grab, newBody, release, step, type Body } from './body'
import { bounds, draw, palette, type Pose } from './draw'
import { emotionAt, type Emotion } from './emotions'

const SLEEP_MS = 120_000 // sans mouvement de souris
const GAZE_MS = 5000 // curseur immobile : regard libre
const DRAG_PX = 4

const canvas = document.getElementById('c') as HTMLCanvasElement
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
let dpr = 1
let world: CompanionWorld | null = null
let look: CompanionLook = { accent: '#7cc4ff', radius: 20, reduced: false }
let pal = palette(ctx, look.accent)
let body: Body | null = null
let pendingFg = true // fenêtre active changée : il ira dessus dès qu'il est posé
let lastFg = 0
let cursor: [number, number] = [-1e5, -1e5]
let movedAt = performance.now()
let down: { x: number; y: number } | null = null
let hover = false
let sleepAt: number | null = null // endormi depuis
let menuHidden = false
let vis = 1 // 0 caché (plein écran, menu), 1 visible
let wasHidden = false
let emotion: { name: Emotion; t0: number } | null = null
const blink = { next: 0, t0: -1e9, dbl: false }
const gaze = { x: 0, y: 0, vx: 0, vy: 0, idle: [0, 0] as [number, number], idleNext: 0 }
const trail: { x: number; y: number; t: number }[] = []
let raf = 0
let last = 0 // dernier pas de simulation
let lastDraw = 0
let box: [number, number, number, number] | null = null
let active = false

const R = (): number => look.radius
const hiddenNow = (): boolean => menuHidden || world?.hidden === true

function setActive(on: boolean): void {
  if (on === active) return
  active = on
  window.companion.active(on)
}

function setHover(on: boolean): void {
  if (on === hover) return
  hover = on
  window.companion.hover(on)
}

function resize(): void {
  dpr = window.devicePixelRatio || 1
  canvas.width = Math.round(innerWidth * dpr)
  canvas.height = Math.round(innerHeight * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  box = null
  wake()
}

function wake(): void {
  if (!raf) raf = requestAnimationFrame(frame)
}

// --- Entrées ---

window.companion.onWorld((next) => {
  world = next
  if (next.fg !== lastFg) {
    lastFg = next.fg
    pendingFg = true
  }
  if (!body) {
    const to = fgTarget(next, next.width / 2, R())
    const p = to && next.platforms.find((pl) => pl.id === to.id)
    body = newBody(p ? p.left + to.dx : next.width / 2, p ? p.y : next.floor)
    if (to && p) body.anchor = to
    body.mode = 'rest'
    pendingFg = false
  }
  wake()
})

window.companion.onLook((next) => {
  look = next
  pal = palette(ctx, next.accent)
  wake()
})

window.companion.onCommand((command) => {
  if (command === 'sleep') sleepAt = performance.now()
  else if (command === 'hide') menuHidden = true
  else {
    menuHidden = false
    sleepAt = null
  }
  setActive(sleepAt === null && !menuHidden)
  wake()
})

function overBody(x: number, y: number): boolean {
  if (!body || vis < 0.5) return false
  return Math.hypot(x - body.x, y - (body.y - R())) < R() * 1.3
}

addEventListener('mousemove', (e) => {
  cursor = [e.clientX, e.clientY]
  movedAt = performance.now()
  if (sleepAt !== null && !menuHidden) {
    sleepAt = null
    setActive(true)
  }
  if (
    down &&
    body &&
    body.mode !== 'held' &&
    Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX
  )
    grab(body)
  setHover(down !== null || overBody(e.clientX, e.clientY))
  wake()
})

addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !overBody(e.clientX, e.clientY)) return
  down = { x: e.clientX, y: e.clientY }
})

addEventListener('mouseup', (e) => {
  if (e.button !== 0 || !down) return
  down = null
  if (body && world && body.mode === 'held') release(body, world, look.reduced)
  else if (body?.mode === 'rest') emotion = { name: 'content', t0: performance.now() } // clic : il est content
  setHover(overBody(e.clientX, e.clientY))
  wake()
})

addEventListener('contextmenu', (e) => {
  e.preventDefault()
  if (overBody(e.clientX, e.clientY)) window.companion.menu()
})

addEventListener('mouseleave', () => {
  if (!down) setHover(false)
})

addEventListener('resize', resize)

// --- Animation ---

function blinkCurve(e: number): number {
  if (e < 0 || e > 190) return 1
  const out = (u: number): number => 1 - (1 - u) ** 3
  if (e < 60) return 1 - 0.9 * out(e / 60)
  if (e < 100) return 0.1
  return 0.1 + 0.9 * out((e - 100) / 90)
}

function blinkAt(now: number): number {
  if (!blink.next) blink.next = now + 800 + Math.random() * 2500
  if (now >= blink.next) {
    blink.t0 = now
    blink.dbl = Math.random() < 0.2
    blink.next = now + 3000 + Math.random() * 4000
  }
  const e = now - blink.t0
  return blink.dbl ? Math.min(blinkCurve(e), blinkCurve(e - 250)) : blinkCurve(e)
}

function gazeTarget(b: Body, now: number): [number, number] {
  const cy = b.y - R()
  if (b.mode === 'held') return [clamp((cursor[0] - b.x) / 30, -1, 1), -0.9]
  if (b.mode !== 'rest') {
    const sp = Math.hypot(b.vx, b.vy) || 1
    return [b.vx / sp, b.vy / sp]
  }
  if (now - movedAt < GAZE_MS) {
    const dx = cursor[0] - b.x
    const dy = cursor[1] - cy
    const d = Math.hypot(dx, dy) || 1
    const m = Math.min(1, d / 120)
    return [(dx / d) * m, (dy / d) * m]
  }
  if (now > gaze.idleNext) {
    gaze.idle = [(Math.random() * 2 - 1) * 0.6, (Math.random() * 2 - 1) * 0.5]
    gaze.idleNext = now + 1500 + Math.random() * 2500
  }
  return gaze.idle
}

function pose(b: Body, now: number, dt: number): Pose {
  const sleeping = sleepAt !== null
  const breath = Math.sin(((now % 4000) / 4000) * Math.PI * 2)
  const calm = b.mode === 'rest' && !sleeping && !look.reduced
  const sleepK = sleeping ? clamp((now - sleepAt!) / 900, 0, 1) : 0
  const emo = emotion ? emotionAt(emotion.name, now - emotion.t0, look.reduced) : null
  if (emotion && !emo) emotion = null
  const tg = gazeTarget(b, now)
  for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.016)); i < n; i++) {
    const h = dt / n
    gaze.vx += (120 * (tg[0] - gaze.x) - 22 * gaze.vx) * h
    gaze.x += gaze.vx * h
    gaze.vy += (120 * (tg[1] - gaze.y) - 22 * gaze.vy) * h
    gaze.y += gaze.vy * h
  }
  const speed = Math.hypot(b.vx, b.vy)
  const moving = b.mode !== 'rest' && b.mode !== 'fade'
  if (moving && speed > 450 && !look.reduced) {
    if (!trail.length || now - (trail.at(-1)?.t ?? 0) >= 16) trail.push({ x: b.x, y: b.y, t: now })
    if (trail.length > 6) trail.shift()
  } else if (trail.length) trail.shift()
  const force = clamp((speed - 450) / 750, 0, 1)
  const k = clamp(speed / 1400, 0, 1)
  const scale = look.reduced ? 1 : 0.6 + 0.4 * vis
  return {
    x: b.x,
    y: b.y + (emo?.y ?? 0),
    R: R() * scale,
    sx: b.sx * (calm ? 1 - 0.015 * breath : 1) * (1 + 0.1 * sleepK) * (emo?.sx ?? 1),
    sy: b.sy * (calm ? 1 + 0.03 * breath : 1) * (1 - 0.14 * sleepK) * (emo?.sy ?? 1),
    rot: b.rot,
    op: b.op * vis,
    eyeOpen: sleeping ? 1 : blinkAt(now) * (emo?.eyeOpen ?? 1),
    eyeScale: (b.mode === 'held' ? 1.1 : 1) * (emo?.eyeScale ?? 1),
    eyeArc: emo?.eyeArc ?? 0,
    eyeLine: sleepK,
    gx: sleeping ? 0 : gaze.x,
    gy: sleeping ? 0.3 * sleepK : gaze.y,
    halo: (emo?.halo ?? (b.mode === 'held' ? 0.75 : 0.6)) * (1 - 0.65 * sleepK),
    haloScale: emo?.haloScale ?? (b.mode === 'fly' ? 1.15 : 1),
    ring: emo?.ring ?? 1,
    ringOp: emo?.ringOp ?? 0,
    stretch:
      moving && speed > 30 && !look.reduced
        ? { a: Math.atan2(b.vy, b.vx), along: 1 + 0.22 * k, across: 1 - 0.13 * k }
        : null,
    trail: trail.map((e, i) => {
      const q = (trail.length - i) / 6
      return { x: e.x, y: e.y, s: 0.48 + 0.42 * (1 - q), a: (0.05 + 0.33 * (1 - q)) * force }
    }),
    zzz: sleeping ? now - sleepAt! : null
  }
}

function frame(now: number): void {
  raf = 0
  if (!world || !body) return
  const sleeping = sleepAt !== null
  const hidden = hiddenNow()
  const busy =
    body.mode !== 'rest' || emotion !== null || trail.length > 0 || (hidden ? vis > 0 : vis < 1)
  const interval = busy ? 15 : sleeping ? 66 : 33
  if (now - lastDraw < interval) {
    raf = requestAnimationFrame(frame)
    return
  }
  lastDraw = now
  const dt = Math.min(0.05, (now - (last || now)) / 1000)
  last = now
  // Caché (plein écran, menu) : se replie ; revient posé sur la fenêtre active.
  vis = clamp(vis + (hidden ? -dt / 0.22 : dt / 0.28), 0, 1)
  if (wasHidden && !hidden) {
    const to = fgTarget(world, body.x, R())
    const p = to && world.platforms.find((pl) => pl.id === to.id)
    if (to && p) Object.assign(body, { x: p.left + to.dx, y: p.y, anchor: to, mode: 'rest' })
  }
  wasHidden = hidden
  if (!sleeping && !hidden && performance.now() - movedAt > SLEEP_MS && body.mode === 'rest') {
    sleepAt = now
    setActive(false)
  }
  if (!hidden && !sleeping && body.mode === 'rest' && pendingFg) {
    pendingFg = false
    const to = fgTarget(world, body.x, R())
    if (to && to.id !== body.anchor?.id) go(body, world, to, R(), look.reduced)
  }
  const event = step(body, world, dt, R(), look.reduced, cursor)
  if (event === 'lost') emotion = { name: 'surpris', t0: now }

  const p = pose(body, now, dt)
  if (box) ctx.clearRect(box[0], box[1], box[2], box[3])
  box = null
  if (p.op > 0.003) {
    draw(ctx, p, pal)
    box = bounds(p)
  }
  if (down === null) setHover(overBody(cursor[0], cursor[1])) // il passe sous le curseur
  if (hidden && vis === 0) return // plus aucune image jusqu'au prochain monde ou ordre
  raf = requestAnimationFrame(frame)
}

resize()
setActive(true)
