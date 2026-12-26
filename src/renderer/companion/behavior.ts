// Machine à états du corps du compagnon (SPEC › Comportement) : Posé, Se déplace, Chute, Attrapé,
// Endormi, Caché. Pur : ni DOM ni window, le calque (Companion.svelte) appelle step puis figure.
// Coordonnées globales (pixels Electron de l'écran virtuel), position = point de contact.

import {
  COMPANION_EMOTIONS,
  type BodyMove,
  type BodySnapshot,
  type BodyState,
  type CompanionBody,
  type CompanionGesture,
  type CompanionWorld,
  type Platform
} from '../../shared/api'
import type { Bounds } from '../../shared/model'
import { EMOTION_LOOPS, emotionPose, type Emotion } from './emotions'
import { FX_OF } from './fx'
import {
  anchorStep,
  bounceSpeed,
  clamp,
  fallStep,
  flightDuration,
  flightEase,
  flightPoint,
  gestureVelocity,
  impactSquash,
  jumpPoint,
  planJump,
  platformBelow,
  pointOn,
  slideStep,
  type JumpPlan,
  type Sample
} from './physics'
import { BASE_POSE, type Figure, type Pose, type TrailDot } from './pose'
import { EASES, sampleTrack, stepSpring, type Point, type SpringState } from './springs'
import { TUNING } from './tuning'

export type { Emotion }

const T = TUNING

// Place sur une fenêtre (ou le sol d'un écran) : suivie par la fenêtre, jamais par l'id du segment.
interface Anchor {
  win: string | null
  screen: number
  offset: number // x - left de la fenêtre
}

type MoveKind = 'jump' | 'flight' | 'fade'

interface Move {
  kind: MoveKind
  t0: number // ms
  prep: number // ms d'anticipation avant de quitter le sol
  from: Point
  to: Anchor
  platform: Platform // segment visé, dernier connu
  plan: JumpPlan | null
  duration: number // s en l'air
  dir: number // sens horizontal, -1 ou 1
  jumped: boolean // fondu : déjà déplacé sur la cible
}

interface Hold {
  x: SpringState
  y: SpringState
  pointer: Point
  samples: Sample[]
  t0: number
  shake: { x: number; dir: number; turns: number[] } // secoué : allers-retours récents
}

interface HistoryDot {
  x: number
  y: number
  sy: number
  t: number
}

export interface Body {
  state: BodyState
  x: number
  y: number
  vx: number
  vy: number
  perch: string | null
  target: string | null
  hiddenUntil: number | null
  // Interne
  random: () => number // remplaçable dans les tests
  world: CompanionWorld
  diameter: number
  active: string | null // fenêtre active déjà prise en compte
  platform: Platform | null // segment porté, gardé entre deux mondes
  anchor: Anchor | null
  spot: SpringState // x réel sur la plateforme (ressort d'accrochage)
  slide: number // glissade au sol, px/s
  move: Move | null
  hold: Hold | null
  hideT0: number
  hiddenScreen: number | null
  appearT0: number | null
  emotion: Emotion
  emotionT0: number
  prevEmotion: Emotion | null
  prevEmotionT0: number
  sleepT0: number
  deepSleep: boolean // menu « Dormir » : seul un clic le réveille
  wantSleep: boolean
  pointer: Point | null
  pointerT: number // dernier mouvement du curseur
  blink: { next: number; t0: number; double: boolean }
  gaze: { x: SpringState; y: SpringState; idle: Point; idleNext: number }
  emotionGaze: boolean // l'émotion impose le regard
  eyes: number // échelle physique des yeux, lissée
  windowSpeed: number // px/s de la fenêtre portée
  edge: { left: number; time: number } | null
  shape: { sx: SpringState; sy: SpringState; rot: SpringState }
  flashT: number
  hist: HistoryDot[]
  reduced: boolean // mouvement réduit du dernier pas
  stay: boolean // lancé à la main : reste où il atterrit jusqu'au prochain changement de fenêtre active
  appearScale: boolean // le fondu d'entrée fait aussi grossir (pas pour un corps repris en mouvement)
  listening: boolean // bulle ouverte : ne suit plus la fenêtre active et ne s'endort pas
  roam: { next: number; walk: number | null; dir: number; px: number } // walk : px restants à marcher
  away: boolean // en visite de lui-même sur une autre fenêtre que l'active
  pet: { x: number; dir: number; turns: number[]; last: number } // caresse en cours
  rest: Emotion // où il revient après une émotion courte (réfléchit, si Claude travaille)
  woozy: boolean // secoué ou tombé de haut : tournis une fois posé
  tag: { until: number; near: number | null; escapes: number } | null // jeu du chat
  look: { x: number; y: number; until: number } | null // geste « montrer » : regarde ce point
}

export interface Tick {
  now: number
  dt: number // s, borné à 0,05
  world: CompanionWorld
  pointer: { x: number; y: number } | null // curseur global si connu
  diameter: number
  reduced: boolean
  roam?: boolean // libre de se balader (réglage, bulle et menu fermés, pas de musique)
}

const spring = (x: number): SpringState => ({ x, v: 0 })
const POSE_KEYS = Object.keys(BASE_POSE) as (keyof Pose)[]

/* ---------- Monde ---------- */

function anchorOf(p: Platform, x: number): Anchor {
  return { win: p.win, screen: p.screen, offset: x - p.left }
}

function segmentsOf(world: CompanionWorld, a: Anchor): Platform[] {
  return world.platforms.filter((p) =>
    a.win !== null ? p.win === a.win : p.win === null && p.screen === a.screen
  )
}

function samePlace(a: Platform, b: Platform | null): boolean {
  if (!b) return false
  return a.win !== null ? a.win === b.win : b.win === null && a.screen === b.screen
}

interface Resolved {
  platform: Platform
  inside: boolean // le point d'accroche est sur une partie visible
  x: number // point d'accroche, ou point visible le plus proche
}

// Retrouve la place dans le monde : null si la fenêtre (ou le sol) n'y est plus.
function resolve(world: CompanionWorld, a: Anchor, diameter: number): Resolved | null {
  const segs = segmentsOf(world, a)
  const first = segs[0]
  if (!first) return null
  const ax = first.left + a.offset
  const margin = (diameter / 2) * T.anchor.edgeMargin
  let best = first
  let bx = pointOn(first, ax, diameter)
  let bd = Infinity
  for (const p of segs) {
    if (ax >= p.x1 + margin && ax <= p.x2 - margin) return { platform: p, inside: true, x: ax }
    const x = pointOn(p, ax, diameter)
    const d = Math.abs(x - ax)
    if (d < bd) {
      bd = d
      best = p
      bx = x
    }
  }
  return { platform: best, inside: false, x: bx }
}

function screenAt(world: CompanionWorld, x: number, y: number): number | null {
  for (const s of world.screens) {
    const a = s.area
    if (x >= a.x && x < a.x + a.width && y >= a.y && y <= a.y + a.height) return s.id
  }
  return null
}

// Haut de la zone de travail des écrans sous x (l'arc d'un vol ne sort pas par le haut).
function topOfScreens(world: CompanionWorld, x: number): number {
  let top = Infinity
  for (const s of world.screens)
    if (x >= s.area.x && x < s.area.x + s.area.width) top = Math.min(top, s.area.y)
  return top === Infinity ? -Infinity : top
}

function bodyScreen(body: Body): number | null {
  if ((body.state === 'perched' || body.state === 'asleep') && body.platform)
    return body.platform.screen
  return screenAt(body.world, body.x, body.y - body.diameter / 2)
}

// SPEC : la fenêtre active si son bord est visible ; sinon la plateforme visible la plus proche ;
// sinon le sol. Les écrans en plein écran sont exclus.
export function choosePlatform(
  world: CompanionWorld,
  x: number,
  y: number,
  diameter: number
): Platform | null {
  const busy = new Set(world.screens.filter((s) => s.busy).map((s) => s.id))
  const free = world.platforms.filter((p) => !busy.has(p.screen))
  const nearest = (list: Platform[]): Platform | null => {
    let best: Platform | null = null
    let bd = Infinity
    for (const p of list) {
      const d = Math.hypot(pointOn(p, x, diameter) - x, p.y - y)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }
  if (world.active) {
    const a = nearest(free.filter((p) => p.win === world.active))
    if (a) return a
  }
  const w = nearest(free.filter((p) => p.win !== null))
  if (w) return w
  const floors = free.filter((p) => p.win === null)
  const here = screenAt(world, x, y - 1)
  const own = floors.filter((p) => p.screen === here)
  return nearest(own.length ? own : floors)
}

// Raccourci « lui parler » : plateforme visible la plus proche du curseur, sols compris, hors
// écrans en plein écran ; screen donné : sur cet écran seulement. null : rien de libre.
export function nearestPlatform(
  world: CompanionWorld,
  x: number,
  y: number,
  diameter: number,
  screen: number | null = null
): Platform | null {
  const busy = new Set(world.screens.filter((s) => s.busy).map((s) => s.id))
  let best: Platform | null = null
  let bd = Infinity
  for (const p of world.platforms) {
    if (busy.has(p.screen) || (screen !== null && p.screen !== screen)) continue
    const d = Math.hypot(pointOn(p, x, diameter) - x, p.y - y)
    if (d < bd) {
      bd = d
      best = p
    }
  }
  return best
}

/* ---------- Création, instantané ---------- */

function blank(world: CompanionWorld, diameter: number, now: number, reduced: boolean): Body {
  return {
    state: 'perched',
    x: world.cursor.x,
    y: world.cursor.y,
    vx: 0,
    vy: 0,
    perch: null,
    target: null,
    hiddenUntil: null,
    random: Math.random,
    world,
    diameter,
    active: world.active,
    platform: null,
    anchor: null,
    spot: spring(world.cursor.x),
    slide: 0,
    move: null,
    hold: null,
    hideT0: now,
    hiddenScreen: null,
    appearT0: null,
    emotion: 'neutral',
    emotionT0: now,
    prevEmotion: null,
    prevEmotionT0: now,
    sleepT0: now,
    deepSleep: false,
    wantSleep: false,
    pointer: null,
    pointerT: now,
    blink: { next: NaN, t0: -1e9, double: false },
    gaze: { x: spring(0), y: spring(0), idle: { x: 0, y: 0 }, idleNext: NaN },
    emotionGaze: false,
    eyes: 1,
    windowSpeed: 0,
    edge: null,
    shape: { sx: spring(1), sy: spring(1), rot: spring(0) },
    flashT: -1e9,
    hist: [],
    reduced,
    stay: false,
    appearScale: true,
    listening: false,
    roam: { next: NaN, walk: null, dir: 1, px: 0 },
    away: false,
    pet: { x: 0, dir: 0, turns: [], last: -1e9 },
    rest: 'neutral',
    woozy: false,
    tag: null,
    look: null
  }
}

// Segment d'après un id d'instantané (les numéros de segment changent : on suit la fenêtre).
function findPlatform(
  world: CompanionWorld,
  id: string | null,
  x: number,
  y: number,
  diameter: number
): Platform | null {
  const byId = id ? world.platforms.find((p) => p.id === id) : undefined
  if (byId) {
    const r = resolve(world, anchorOf(byId, x), diameter)
    return r ? r.platform : byId
  }
  return world.platforms.find((p) => x >= p.x1 && x <= p.x2 && Math.abs(p.y - y) < 2) ?? null
}

export function createBody(
  snapshot: BodySnapshot | null,
  world: CompanionWorld,
  diameter: number,
  now: number,
  reduced: boolean
): Body {
  const body = blank(world, diameter, now, reduced)
  if (!snapshot) {
    const c = world.cursor
    const p = choosePlatform(world, c.x, c.y, diameter)
    if (p) appear(body, p, pointOn(p, c.x, diameter), now)
    else hideNow(body, now)
    return body
  }
  body.x = snapshot.x
  body.y = snapshot.y
  body.vx = snapshot.vx
  body.vy = snapshot.vy
  body.spot = spring(snapshot.x)
  body.hiddenUntil = snapshot.hiddenUntil
  body.away = snapshot.away === true
  switch (snapshot.state) {
    case 'hidden':
      hideNow(body, now)
      break
    case 'perched':
    case 'asleep': {
      const p = findPlatform(world, snapshot.perch, snapshot.x, snapshot.y, diameter)
      if (!p) {
        startFall(body, now)
        break
      }
      land(body, p, snapshot.x, 0, now)
      if (snapshot.state === 'asleep') enterSleep(body, now - T.sleep.entryMs, false)
      break
    }
    case 'moving': {
      if (restoreMove(body, snapshot)) break
      const p =
        findPlatform(world, snapshot.target, snapshot.x, snapshot.y, diameter) ??
        choosePlatform(world, snapshot.x, snapshot.y, diameter)
      if (p) startMove(body, p, pointOn(p, snapshot.x, diameter), now, reduced, false)
      else startFall(body, now)
      break
    }
    default:
      startFall(body, now) // chute, ou attrapé dans l'autre calque : la souris est perdue
  }
  // Arrivée au repos dans ce calque : fondu entrant. En plein vol ou en chute, aucun fondu (le
  // passage d'un écran à l'autre reste continu), sauf en mouvement réduit.
  const resting = body.state === 'perched' || body.state === 'asleep'
  if (resting || (reduced && body.state !== 'hidden')) {
    body.appearT0 = now
    body.appearScale = resting
  }
  return body
}

// Reprend un déplacement passé par un autre calque, au même point. false : move absent ou invalide.
function restoreMove(body: Body, snap: BodySnapshot): boolean {
  const mv = snap.move
  if (!mv || !snap.target) return false
  const nums = [mv.t0, mv.prep, mv.fromX, mv.fromY, mv.offset, mv.duration, mv.dir, mv.jumped]
  const plan = [mv.vy0, mv.y0, mv.ty0, mv.apex]
  if (![...nums, ...plan].every(Number.isFinite)) return false
  const kind = mv.kind
  if (kind !== 'jump' && kind !== 'flight' && kind !== 'fade') return false
  if (mv.prep < 0 || (kind !== 'fade' && !(mv.duration > 0))) return false
  const byId = body.world.platforms.find((p) => p.id === snap.target)
  if (!byId) return false
  const to = anchorOf(byId, byId.left + mv.offset)
  const r = resolve(body.world, to, body.diameter)
  const platform = r ? r.platform : byId
  body.state = 'moving'
  body.move = {
    kind,
    t0: mv.t0,
    prep: mv.prep,
    from: { x: mv.fromX, y: mv.fromY },
    to,
    platform,
    plan:
      kind === 'jump'
        ? { duration: mv.duration, vy0: mv.vy0, y0: mv.y0, ty0: mv.ty0, apex: mv.apex }
        : null,
    duration: mv.duration,
    dir: mv.dir < 0 ? -1 : 1,
    jumped: mv.jumped > 0
  }
  body.target = platform.id
  body.perch = null
  return true
}

function moveOf(m: Move): BodyMove {
  return {
    kind: m.kind,
    t0: m.t0,
    prep: m.prep,
    fromX: m.from.x,
    fromY: m.from.y,
    offset: m.to.offset,
    duration: m.duration,
    dir: m.dir,
    jumped: m.jumped ? 1 : 0,
    vy0: m.plan?.vy0 ?? 0,
    y0: m.plan?.y0 ?? 0,
    ty0: m.plan?.ty0 ?? 0,
    apex: m.plan?.apex ?? 0
  }
}

export function snapshot(body: Body): BodySnapshot {
  return {
    state: body.state,
    perch: body.perch,
    x: body.x,
    y: body.y,
    vx: body.vx,
    vy: body.vy,
    target: body.target,
    hiddenUntil: body.hiddenUntil,
    away: body.away,
    ...(body.state === 'moving' && body.move ? { move: moveOf(body.move) } : {})
  }
}

export function report(body: Body): CompanionBody {
  return { state: body.state, perch: body.perch, x: body.x, y: body.y }
}

/* ---------- Transitions ---------- */

export function setEmotion(body: Body, emotion: Emotion, now: number): void {
  body.prevEmotion = body.emotion
  body.prevEmotionT0 = body.emotionT0
  body.emotion = emotion
  body.emotionT0 = now
}

function kick(body: Body, squash: number, now: number): void {
  if (squash <= 0 || body.reduced) return
  body.shape.sy = spring(1 - squash)
  body.shape.sx = spring(1 + squash * T.fall.impactWiden)
  body.flashT = now
}

// Se pose sur p au point x.
function land(body: Body, p: Platform, x: number, squash: number, now: number): void {
  body.state = 'perched'
  body.move = null
  body.hold = null
  body.target = null
  body.platform = p
  body.perch = p.id
  body.anchor = anchorOf(p, x)
  body.spot = spring(x)
  body.x = x
  body.y = p.y
  body.vx = 0
  body.vy = 0
  body.slide = 0
  body.edge = { left: p.left, time: body.world.time }
  body.windowSpeed = 0
  kick(body, squash, now)
}

// Apparaît en fondu sur p (lancement, fin de Caché).
function appear(body: Body, p: Platform, x: number, now: number): void {
  land(body, p, x, 0, now)
  body.appearT0 = now
  body.appearScale = true
  body.active = body.world.active
  body.pointerT = now
  body.hiddenUntil = null
}

function startFall(body: Body, now: number): void {
  if (body.state === 'asleep') setEmotion(body, 'surprised', now)
  body.deepSleep = false
  body.stay = false
  body.state = 'falling'
  body.move = null
  body.hold = null
  body.platform = null
  body.anchor = null
  body.perch = null
  body.target = null
  body.slide = 0
}

function startMove(
  body: Body,
  p: Platform,
  tx: number,
  now: number,
  reduced: boolean,
  prep: boolean
): void {
  const from = { x: body.x, y: body.y }
  const to = { x: tx, y: p.y }
  const fromScreen = bodyScreen(body)
  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  let kind: MoveKind = 'fade'
  let plan: JumpPlan | null = null
  let duration = 0
  let prepMs = 0
  if (!reduced) {
    plan = dist <= T.jump.maxDistance && fromScreen === p.screen ? planJump(from, to) : null
    kind = plan ? 'jump' : 'flight'
    duration = plan ? plan.duration : flightDuration(from, to)
    if (prep) prepMs = plan ? T.jump.prepMs : T.flight.prepMs
  }
  body.state = 'moving'
  body.move = {
    kind,
    t0: now,
    prep: prepMs,
    from,
    to: anchorOf(p, tx),
    platform: p,
    plan,
    duration,
    dir: to.x >= from.x ? 1 : -1,
    jumped: false
  }
  body.target = p.id
  body.perch = null
  body.platform = null
  body.anchor = null
  body.slide = 0
  body.hold = null
}

function enterSleep(body: Body, at: number, deep: boolean): void {
  body.state = 'asleep'
  body.sleepT0 = at
  body.deepSleep = deep
  body.wantSleep = false
  setEmotion(body, 'asleep', at)
}

function wake(body: Body, now: number): void {
  // Longue absence : il salue ; simple somme : il sursaute.
  const missed = now - body.sleepT0 > T.sleep.missedMs
  body.state = 'perched'
  body.deepSleep = false
  body.pointerT = now
  setEmotion(body, missed ? 'hello' : 'surprised', now)
}

function enterHidden(body: Body, now: number): void {
  body.hiddenScreen = bodyScreen(body)
  body.state = 'hidden'
  body.hideT0 = now
  body.move = null
  body.hold = null
  body.platform = null
  body.anchor = null
  body.perch = null
  body.target = null
  body.slide = 0
  body.vx = 0
  body.vy = 0
  body.deepSleep = false
  body.wantSleep = false
  body.appearT0 = null
  if (body.emotion === 'asleep') setEmotion(body, 'neutral', now)
}

// Caché sans fondu (instantané, aucun écran libre).
function hideNow(body: Body, now: number): void {
  enterHidden(body, now)
  body.hideT0 = now - T.hide.outMs
}

/* ---------- API du calque ---------- */

export function hitTest(body: Body, x: number, y: number, diameter: number): boolean {
  if (body.state === 'hidden') return false
  if (body.state === 'moving' && body.move?.kind === 'fade') return false // fondu en cours
  const r = diameter / 2
  return Math.hypot(x - body.x, y - (body.y - r)) <= r * T.grab.hitRadius
}

export function grab(body: Body, x: number, y: number, now: number): void {
  if (body.state === 'hidden') return
  body.state = 'grabbed'
  body.move = null
  body.platform = null
  body.anchor = null
  body.perch = null
  body.target = null
  body.slide = 0
  body.deepSleep = false
  body.wantSleep = false
  body.hold = {
    x: spring(body.x),
    y: spring(body.y),
    pointer: { x, y },
    samples: [{ x, y, t: now }],
    t0: now,
    shake: { x, dir: 0, turns: [] }
  }
  body.pointer = { x, y }
  body.pointerT = now
  setEmotion(body, 'surprised', now)
}

export function drag(body: Body, x: number, y: number, now: number): void {
  const h = body.hold
  if (body.state !== 'grabbed' || !h) return
  h.pointer = { x, y }
  h.samples.push({ x, y, t: now })
  while (h.samples.length > 2 && (h.samples[0]?.t ?? now) < now - T.grab.keepMs) h.samples.shift()
  body.pointer = { x, y }
  body.pointerT = now
  shaken(body, h, x, now)
}

// Secoué de gauche à droite : il a le tournis, et encore une fois posé.
function shaken(body: Body, h: Hold, x: number, now: number): void {
  const s = h.shake
  if (Math.abs(x - s.x) < T.dizzy.minPx) return
  const dir = Math.sign(x - s.x)
  s.x = x
  if (s.dir !== 0 && dir !== s.dir) s.turns.push(now)
  s.dir = dir
  s.turns = s.turns.filter((t) => now - t < T.dizzy.withinMs)
  if (s.turns.length < T.dizzy.turns) return
  s.turns = []
  body.woozy = true
  if (body.emotion !== 'dizzy') setEmotion(body, 'dizzy', now)
}

export function release(body: Body, now: number): void {
  const h = body.hold
  if (body.state !== 'grabbed' || !h) return
  const v = gestureVelocity(h.samples, now)
  startFall(body, now)
  body.vx = v.vx
  body.vy = v.vy
  // Posé là où on l'a lancé jusqu'au prochain changement de fenêtre active.
  body.stay = true
  body.active = body.world.active
}

export function sleep(body: Body, now: number): void {
  if (body.state === 'perched' && !body.move) enterSleep(body, now, true)
  else if (body.state === 'asleep') body.deepSleep = true
  else if (body.state !== 'hidden') body.wantSleep = true
}

export function hide(body: Body, until: number, now: number): void {
  body.hiddenUntil = until
  if (body.state !== 'hidden') enterHidden(body, now)
}

// Bulle ouverte ou fermée. Ouverte : réveillé, reste où il est tant qu'on lui parle.
export function listen(body: Body, on: boolean, now: number): void {
  if (on === body.listening) return
  body.listening = on
  body.pointerT = now
  if (!on) return
  body.wantSleep = false
  if (body.state === 'asleep') wake(body, now)
}

// Raccourci : vient sur la plateforme la plus proche du curseur (même caché) ; rien de libre ou
// tenu à la souris : reste où il est.
export function summon(body: Body, x: number, y: number, now: number): void {
  comeTo(body, x, y, now, null)
}

// Va sur la plateforme libre la plus proche de (x, y) : vole, saute, ou apparaît s'il était caché.
// false : tenu à la souris ou rien de libre.
function comeTo(body: Body, x: number, y: number, now: number, screen: number | null): boolean {
  if (body.state === 'grabbed') return false
  const d = body.diameter
  const p = nearestPlatform(body.world, x, y, d, screen)
  if (!p) return false
  const tx = pointOn(p, x, d)
  body.pointerT = now
  body.wantSleep = false
  if (body.state === 'hidden') {
    appear(body, p, tx, now)
    return true
  }
  if (body.state === 'asleep') wake(body, now)
  if (body.state === 'perched' && samePlace(p, body.platform) && Math.abs(tx - body.x) < d)
    return true
  startMove(body, p, tx, now, body.reduced, body.state === 'perched')
  return true
}

/* ---------- Gestes de Claude (V2) ---------- */

// Geste demandé par Claude, coordonnées globales (celles du corps). screen : écran du calque, le
// seul où il va (SPEC › V2, limite assumée). false : ignoré (tenu à la souris).
export function gesture(
  body: Body,
  g: CompanionGesture,
  now: number,
  screen: number | null
): boolean {
  if (body.state === 'grabbed') return false
  switch (g.kind) {
    case 'goto':
      if (Number.isFinite(g.x) && Number.isFinite(g.y)) settleAt(body, g.x, g.y, now, screen)
      return true
    case 'point': {
      const c = centerOf(g.rect)
      if (!c) return true
      settleAt(body, c.x, c.y, now, screen)
      body.look = { x: c.x, y: c.y, until: now + T.gesture.lookMs }
      return true
    }
    case 'emotion':
      if (!COMPANION_EMOTIONS.includes(g.emotion)) return true // inconnue : sans effet
      if (body.state === 'asleep') wake(body, now)
      setEmotion(body, g.emotion, now)
      return true
  }
}

// Mode prof : il se pose à côté de la zone à utiliser (jamais dessus, il prendrait les clics), sur
// son écran, et la regarde jusqu'à l'étape suivante.
export function attend(body: Body, rect: Bounds, now: number): void {
  const c = centerOf(rect)
  if (!c || body.state === 'grabbed') return
  const on = body.world.screens.find(
    ({ area: a }) => c.x >= a.x && c.x < a.x + a.width && c.y >= a.y && c.y < a.y + a.height
  )
  const away = T.guide.away * body.diameter
  const right = rect.x + rect.width + away
  const fits = !on || right < on.area.x + on.area.width - body.diameter
  settleAt(body, fits ? right : rect.x - away, c.y, now, on?.id ?? null)
  body.look = { x: c.x, y: c.y, until: now + T.guide.lookMs }
}

// Envoyé par Claude : il reste où il arrive jusqu'au prochain changement de fenêtre active.
function settleAt(body: Body, x: number, y: number, now: number, screen: number | null): void {
  if (!comeTo(body, x, y, now, screen)) return
  body.stay = true
  body.active = body.world.active
}

function centerOf(r: Bounds): Point | null {
  const ok = [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width >= 0 && r.height >= 0
  return ok ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null
}

// Halo du geste « montrer » en coordonnées du calque, un peu plus grand que la zone. null : la
// zone ne touche pas l'écran du calque (ou n'est pas valide).
export function haloBox(rect: Bounds, area: Bounds): Bounds | null {
  if (!centerOf(rect)) return null
  const touches =
    rect.x < area.x + area.width &&
    rect.x + rect.width > area.x &&
    rect.y < area.y + area.height &&
    rect.y + rect.height > area.y
  if (!touches) return null
  const pad = T.gesture.haloPad
  return {
    x: rect.x - area.x - pad,
    y: rect.y - area.y - pad,
    width: rect.width + 2 * pad,
    height: rect.height + 2 * pad
  }
}

/* ---------- Pas de simulation ---------- */

export function step(body: Body, tick: Tick): void {
  const now = tick.now
  const dt = clamp(tick.dt, 0, 0.05)
  const fresh = tick.world !== body.world
  body.world = tick.world
  body.diameter = tick.diameter
  body.reduced = tick.reduced
  watchPointer(body, tick.pointer ?? tick.world.cursor, now)

  // Caché interrompt tout, sauf la souris qui le tient et un déplacement (sa cible est libre).
  const s = body.state
  if (s !== 'hidden' && s !== 'grabbed' && s !== 'moving') {
    const id = bodyScreen(body)
    if (id !== null && tick.world.screens.some((sc) => sc.id === id && sc.busy))
      enterHidden(body, now)
  }

  switch (body.state) {
    case 'hidden':
      stepHidden(body, now)
      break
    case 'grabbed':
      stepGrabbed(body, dt, tick.reduced)
      break
    case 'falling':
      stepFalling(body, dt, now, tick.reduced)
      break
    case 'moving':
      stepMoving(body, dt, now, tick.reduced, fresh)
      break
    case 'perched':
    case 'asleep':
      stepPerched(body, dt, now, tick.reduced, fresh)
      break
  }
  stepRoam(body, now, tick)
  stepTag(body, now, tick.reduced)

  stepShape(body, dt, now, tick.reduced)
  stepEmotion(body, now, tick.reduced)
  stepEyes(body, dt, now)
  stepBlink(body, now)
  stepHistory(body, now, tick.reduced)
  if (body.appearT0 !== null && now - body.appearT0 > Math.max(T.hide.inMs, T.hide.scaleInMs))
    body.appearT0 = null
}

function watchPointer(body: Body, p: Point, now: number): void {
  if (!body.pointer) {
    body.pointer = { x: p.x, y: p.y }
    return
  }
  if (Math.hypot(p.x - body.pointer.x, p.y - body.pointer.y) < T.sleep.pointerPx) return
  body.pointer = { x: p.x, y: p.y }
  body.pointerT = now
  if (body.state === 'asleep' && !body.deepSleep) wake(body, now)
}

function stepPerched(body: Body, dt: number, now: number, reduced: boolean, fresh: boolean): void {
  const world = body.world
  const d = body.diameter
  const a = body.anchor
  if (!a || !body.platform) {
    startFall(body, now)
    return
  }
  if (fresh) {
    const r = resolve(world, a, d)
    if (!r) {
      startFall(body, now) // fenêtre fermée, réduite, agrandie ou entièrement couverte
      return
    }
    measureEdge(body, r.platform)
    body.platform = r.platform
    body.perch = r.platform.id
    if (!r.inside && body.slide === 0) {
      // Une fenêtre passe devant : glisse ou saute vers la partie visible la plus proche.
      const ax = r.platform.left + a.offset
      if (Math.abs(r.x - ax) <= d * T.anchor.glideMax) a.offset = r.x - r.platform.left
      else {
        startMove(body, r.platform, r.x, now, reduced, true)
        return
      }
    }
    if (body.state === 'perched' && wantsActive(body)) {
      body.active = world.active
      body.stay = false
      body.away = false
      const cp = choosePlatform(world, body.x, body.y, d)
      if (cp && !samePlace(cp, body.platform)) {
        startMove(body, cp, pointOn(cp, body.x, d), now, reduced, true)
        return
      }
    }
  }
  const p = body.platform
  if (body.slide !== 0) {
    // Glissade après un lancer : frottement, tombe au bout du bord.
    const v = body.slide
    a.offset += v * dt
    body.slide = slideStep(v, dt)
    const ax = p.left + a.offset
    body.spot = { x: ax, v: body.slide }
    const seg = segmentsOf(world, a).find((q) => ax >= q.x1 && ax <= q.x2)
    if (!seg) {
      body.x = ax
      startFall(body, now)
      body.vx = v
      body.vy = 0
      return
    }
    body.platform = seg
    body.perch = seg.id
  } else if (body.roam.walk !== null) stepWalk(body, p, a, dt)
  else anchorStep(body.spot, p.left + a.offset, dt, reduced)
  body.x = body.spot.x
  body.y = body.platform.y
  body.vx = 0
  body.vy = 0
  if (
    body.state === 'perched' &&
    body.slide === 0 &&
    !body.listening &&
    (body.wantSleep || now - body.pointerT >= T.sleep.afterMs)
  )
    enterSleep(body, now, body.wantSleep)
}

// Nouvelle fenêtre active, ou posé au sol alors que la fenêtre active est visible (sauf lancé).
function wantsActive(body: Body): boolean {
  const w = body.world
  if (body.listening) return false
  if (w.active !== body.active) return true
  if (body.stay || body.away) return false
  return (
    body.platform?.win === null && w.active !== null && w.platforms.some((p) => p.win === w.active)
  )
}

/* ---------- Vie libre ---------- */

// Marche à petits pas le long du bord ; s'arrête au bout, ou si la fenêtre bouge.
function stepWalk(body: Body, p: Platform, a: Anchor, dt: number): void {
  const w = body.roam
  const go = Math.min(T.roam.speed * dt, w.walk ?? 0)
  const x = p.left + a.offset + w.dir * go
  const half = body.diameter / 2
  if (x < p.x1 + half || x > p.x2 - half || Math.abs(body.windowSpeed) > 1) w.walk = null
  else {
    a.offset = x - p.left
    w.px += go
    w.walk = (w.walk ?? 0) - go
    if (w.walk <= 0) w.walk = null
  }
  body.spot = spring(p.left + a.offset)
}

const nextRoam = (body: Body, now: number): number =>
  now + T.roam.minMs + body.random() * T.roam.spreadMs

// De temps en temps il s'occupe : il marche, visite une fenêtre, regarde autour, s'étire. Jamais
// quand on s'approche de lui, ni là où on l'a posé à la main ou envoyé (sauf sur place).
function stepRoam(body: Body, now: number, tick: Tick): void {
  const r = body.roam
  const at = body.pointer
  const close =
    at !== null &&
    Math.hypot(at.x - body.x, at.y - (body.y - body.diameter / 2)) < T.roam.clear * body.diameter
  if (
    body.state !== 'perched' ||
    !tick.roam ||
    body.tag ||
    body.listening ||
    tick.reduced ||
    body.look
  ) {
    r.walk = null
    r.next = NaN
    return
  }
  if (close) r.walk = null
  if (Number.isNaN(r.next)) r.next = nextRoam(body, now)
  if (now < r.next || r.walk !== null) return
  r.next = nextRoam(body, now)
  if (close || body.slide !== 0 || body.emotion !== 'neutral') return
  const dice = body.random()
  if (!body.stay && dice < 0.55) return startWalk(body)
  if (!body.stay && dice < 0.7 && visit(body, now)) return
  if (dice < 0.78) setEmotion(body, 'stretch', now)
  else if (dice < 0.84) setEmotion(body, 'flip', now)
  else if (dice < 0.9) setEmotion(body, 'happy', now)
  else {
    setEmotion(body, 'curious', now)
    const side = body.random() < 0.5 ? -1 : 1
    body.look = { x: body.x + side * 400, y: body.y - 200, until: now + T.roam.lookMs }
  }
}

function startWalk(body: Body): void {
  const p = body.platform
  if (!p) return
  // Vers le côté qui a le plus de place, avec un peu de hasard.
  const right = body.random() < (p.x2 - body.x) / Math.max(1, p.x2 - p.x1)
  body.roam.dir = right ? 1 : -1
  body.roam.walk = T.roam.minPx + body.random() * T.roam.spreadPx
  body.roam.px = 0
}

// Saute au plus court sur une fenêtre toute proche (même sur l'écran d'à côté) ; déjà en visite, il
// rentre sur la fenêtre active. Jamais au sol, jamais loin.
function visit(body: Body, now: number): boolean {
  const d = body.diameter
  const go = (p: Platform): boolean => {
    startMove(body, p, pointOn(p, body.x, d), now, false, true)
    return true
  }
  if (body.away) {
    body.away = false
    const home = choosePlatform(body.world, body.x, body.y, d)
    if (home && !samePlace(home, body.platform)) return go(home)
  }
  const busy = new Set(body.world.screens.filter((s) => s.busy).map((s) => s.id))
  const near = body.world.platforms.filter(
    (p) =>
      p.win !== null &&
      !busy.has(p.screen) &&
      !samePlace(p, body.platform) &&
      Math.hypot(pointOn(p, body.x, d) - body.x, p.y - body.y) < T.roam.nearPx
  )
  const to = near[Math.floor(body.random() * near.length)]
  if (!to) return false
  body.away = true
  return go(to)
}

// Curseur qui passe et repasse sur lui (x global) : caressé, il est content.
export function pet(body: Body, x: number, now: number): void {
  const p = body.pet
  const dx = x - p.x
  if (Math.abs(dx) < T.pet.minPx) return
  const dir = Math.sign(dx)
  p.x = x
  if (p.dir !== 0 && dir !== p.dir) p.turns.push(now)
  p.dir = dir
  p.turns = p.turns.filter((t) => now - t < T.pet.withinMs)
  if (p.turns.length < T.pet.turns || now - p.last < T.pet.restMs) return
  if (body.state !== 'perched' || (body.emotion !== 'neutral' && body.emotion !== 'curious')) return
  // Caressé encore : câlin.
  const again = now - p.last < T.pet.loveMs
  p.last = now
  p.turns = []
  setEmotion(body, again ? 'love' : 'happy', now)
}

/* ---------- Jeu du chat ---------- */

export function startTag(body: Body, now: number): void {
  if (body.state === 'hidden' || body.state === 'grabbed') return
  if (body.state === 'asleep') wake(body, now)
  body.tag = { until: now + T.tag.ms, near: null, escapes: 0 }
  setEmotion(body, 'hello', now)
}

// Cliqué pendant le jeu : attrapé. false : pas de jeu, le clic garde son sens.
export function tagged(body: Body, now: number): boolean {
  if (!body.tag) return false
  body.tag = null
  setEmotion(body, 'cheer', now)
  return true
}

// Le curseur approche : il file là où il en est le plus loin, un peu moins vite à chaque fois.
function stepTag(body: Body, now: number, reduced: boolean): void {
  const g = body.tag
  if (!g) return
  if (now > g.until || body.listening || body.state === 'hidden' || body.state === 'grabbed') {
    body.tag = null
    if (body.state === 'perched' && !body.listening) setEmotion(body, 'happy', now) // il a gagné
    return
  }
  const at = body.pointer
  const d = body.diameter
  const far = (x: number, y: number): number =>
    at ? Math.hypot(at.x - x, at.y - (y - d / 2)) : Infinity
  if (body.state !== 'perched' || far(body.x, body.y) > T.tag.near * d) {
    g.near = null
    return
  }
  g.near ??= now
  if (now - g.near < T.tag.reactMs + g.escapes * T.tag.tiredMs) return
  const screen = bodyScreen(body)
  const places = body.world.platforms.filter((p) => p.screen === screen)
  let best: { p: Platform; x: number } | null = null
  for (let i = 0; i < T.tag.tries; i++) {
    const p = places[Math.floor(body.random() * places.length)]
    if (!p) return
    const x = pointOn(p, p.x1 + body.random() * (p.x2 - p.x1), d)
    if (!best || far(x, p.y) > far(best.x, best.p.y)) best = { p, x }
  }
  if (!best) return
  g.near = null
  g.escapes++
  body.stay = true // il ne revient pas tout seul sous le curseur
  body.active = body.world.active
  startMove(body, best.p, best.x, now, reduced, true)
}

function measureEdge(body: Body, p: Platform): void {
  const time = body.world.time
  const e = body.edge
  if (e) {
    const span = (time - e.time) / 1000
    if (span > 0) body.windowSpeed = (p.left - e.left) / span
  }
  body.edge = { left: p.left, time }
}

function stepMoving(body: Body, dt: number, now: number, reduced: boolean, fresh: boolean): void {
  const m = body.move
  const world = body.world
  const d = body.diameter
  if (!m) {
    startFall(body, now)
    return
  }
  if (reduced && m.kind !== 'fade') {
    m.kind = 'fade'
    m.t0 = now
    m.prep = 0
  }
  if (fresh) {
    if (world.active !== body.active && !body.listening) {
      body.active = world.active
      body.stay = false
      const cp = choosePlatform(world, body.x, body.y, d)
      if (cp && !samePlace(cp, m.platform)) {
        startMove(body, cp, pointOn(cp, body.x, d), now, reduced, false)
        return
      }
    }
    const r = resolve(world, m.to, d)
    if (!r) {
      const cp = choosePlatform(world, body.x, body.y, d)
      if (cp) startMove(body, cp, pointOn(cp, body.x, d), now, reduced, false)
      else startFall(body, now)
      return
    }
    m.platform = r.platform
    if (!r.inside) m.to.offset = r.x - r.platform.left
    body.target = r.platform.id
  }
  const to = { x: m.platform.left + m.to.offset, y: m.platform.y }
  const t = now - m.t0
  const px = body.x
  const py = body.y
  if (m.kind === 'fade') {
    body.vx = 0
    body.vy = 0
    if (t >= T.fade.outMs) m.jumped = true
    if (m.jumped) {
      body.x = to.x
      body.y = to.y
    }
    if (t >= T.fade.outMs + T.fade.holdMs + T.fade.inMs) land(body, m.platform, to.x, 0, now)
    return
  }
  if (t < m.prep) {
    body.vx = 0
    body.vy = 0
    return
  }
  const ta = (t - m.prep) / 1000
  if (ta >= m.duration) {
    land(body, m.platform, to.x, m.kind === 'jump' ? T.jump.landSquash : T.flight.landSquash, now)
    return
  }
  const q =
    m.kind === 'jump' && m.plan
      ? jumpPoint(m.plan, m.from, to, ta)
      : flightPoint(m.from, to, flightEase(ta / m.duration))
  const r = body.diameter / 2
  q.y = Math.max(q.y, topOfScreens(world, q.x) + 2 * r)
  body.x = q.x
  body.y = q.y
  if (dt > 0) {
    body.vx = (q.x - px) / dt
    body.vy = (q.y - py) / dt
  }
}

function stepFalling(body: Body, dt: number, now: number, reduced: boolean): void {
  const world = body.world
  const d = body.diameter
  if (reduced) {
    // Mouvement réduit : disparaît, réapparaît posé en dessous.
    const p =
      platformBelow(world.platforms, body.x, body.y) ?? choosePlatform(world, body.x, body.y, d)
    if (p) startMove(body, p, pointOn(p, body.x, d), now, true, false)
    return
  }
  const hit = fallStep(body, dt, world.platforms)
  if (hit) {
    body.vx *= T.fall.contactFriction
    kick(body, impactSquash(hit.speed), now)
    if (hit.speed > T.dizzy.fallSpeed) body.woozy = true
    const v = bounceSpeed(hit.speed, false)
    if (v < 0) body.vy = v
    else {
      const vx = body.vx
      land(body, hit.platform, body.x, 0, now)
      body.slide = Math.abs(vx) > T.fall.slideMinSpeed ? vx : 0
      if (body.woozy) setEmotion(body, 'dizzy', now)
      body.woozy = false
    }
    return
  }
  keepOnScreens(body, now)
}

// Bords des écrans : rebondit dessus ; perdu sous tous les écrans → réapparaît.
function keepOnScreens(body: Body, now: number): void {
  const world = body.world
  const r = body.diameter / 2
  if (screenAt(world, body.x, body.y - r) !== null) return
  let best: (typeof world.screens)[number] | null = null
  let bd = Infinity
  for (const s of world.screens) {
    const a = s.area
    const dx = Math.max(a.x - body.x, 0, body.x - (a.x + a.width))
    const dy = Math.max(a.y - body.y, 0, body.y - (a.y + a.height))
    const dist = Math.hypot(dx, dy)
    if (dist < bd) {
      bd = dist
      best = s
    }
  }
  if (!best) return
  const a = best.area
  if (body.y > a.y + a.height + T.fall.lostMargin) {
    const p = choosePlatform(world, body.x, body.y, body.diameter)
    if (p) appear(body, p, pointOn(p, body.x, body.diameter), now)
    else hideNow(body, now)
    return
  }
  if (body.x < a.x + r) {
    body.x = a.x + r
    body.vx = Math.abs(body.vx) * T.fall.wallBounce
  } else if (body.x > a.x + a.width - r) {
    body.x = a.x + a.width - r
    body.vx = -Math.abs(body.vx) * T.fall.wallBounce
  }
  if (body.y - 2 * r < a.y) {
    body.y = a.y + 2 * r
    body.vy = Math.abs(body.vy) * T.fall.bounce
  }
}

function stepGrabbed(body: Body, dt: number, reduced: boolean): void {
  const h = body.hold
  if (!h) return
  const r = body.diameter / 2
  const tx = h.pointer.x
  const ty = h.pointer.y + r * (1 + T.grab.hang)
  if (reduced) {
    h.x = spring(tx)
    h.y = spring(ty)
  } else {
    stepSpring(h.x, tx, T.grab.k, T.grab.c, dt)
    stepSpring(h.y, ty, T.grab.k, T.grab.c, dt)
  }
  body.x = h.x.x
  body.y = h.y.x
  body.vx = h.x.v
  body.vy = h.y.v
}

function stepHidden(body: Body, now: number): void {
  if (body.hiddenUntil !== null && now < body.hiddenUntil) return
  if (now - body.hideT0 < T.hide.outMs) return
  const world = body.world
  if (body.hiddenScreen !== null && world.screens.some((s) => s.id === body.hiddenScreen && s.busy))
    return
  const p = choosePlatform(world, body.x, body.y, body.diameter)
  if (p) appear(body, p, pointOn(p, body.x, body.diameter), now)
}

function stepShape(body: Body, dt: number, now: number, reduced: boolean): void {
  const s = body.shape
  if (reduced) {
    body.shape = { sx: spring(1), sy: spring(1), rot: spring(0) }
    return
  }
  const m = body.state === 'moving' ? body.move : null
  let tsx = 1
  let tsy = 1
  let trot = 0
  if (m && m.kind !== 'fade') {
    const t = now - m.t0
    if (t < m.prep) {
      // Anticipation : écrasement joué à la piste de la planche.
      const jump = m.kind === 'jump'
      s.sx = spring(sampleTrack(jump ? T.jump.prepSx : T.flight.prepSx, t))
      s.sy = spring(sampleTrack(jump ? T.jump.prepSy : T.flight.prepSy, t))
      stepSpring(s.rot, 0, T.shape.tiltK, T.shape.tiltC, dt)
      return
    }
    if (m.kind === 'jump' && m.duration > 0) {
      const u = clamp((t - m.prep) / 1000 / m.duration, 0, 1)
      trot = m.dir * T.jump.lean * (1 - 2 * u)
    }
  } else if (body.state === 'grabbed' && body.hold) {
    tsx = T.grab.sx
    tsy = T.grab.sy
    trot = clamp((body.hold.pointer.x - body.x) * T.grab.tilt, -T.grab.tiltMax, T.grab.tiltMax)
  }
  stepSpring(s.sx, tsx, T.shape.k, T.shape.c, dt)
  stepSpring(s.sy, tsy, T.shape.k, T.shape.c, dt)
  stepSpring(s.rot, trot, T.shape.tiltK, T.shape.tiltC, dt)
}

function stepEmotion(body: Body, now: number, reduced: boolean): void {
  const e = emotionPose(body.emotion, now - body.emotionT0, reduced, body.diameter / 2)
  if (!EMOTION_LOOPS[body.emotion] && e.done) {
    setEmotion(body, body.state === 'asleep' ? 'asleep' : body.rest, now)
    body.emotionGaze = false
    return
  }
  body.emotionGaze = !looking(body, now) && (e.pose.gx !== undefined || e.pose.gy !== undefined)
  if (body.emotionGaze) {
    body.gaze.x = spring(e.pose.gx ?? 0)
    body.gaze.y = spring(e.pose.gy ?? 0)
  }
}

// Geste « montrer » en cours : il regarde la zone (posé, ou en l'air sans élan).
function looking(body: Body, now: number): boolean {
  if (body.look && now >= body.look.until) body.look = null
  return body.look !== null && body.state !== 'grabbed' && body.state !== 'hidden'
}

function stepEyes(body: Body, dt: number, now: number): void {
  const g = T.grab
  let te = 1
  if (body.state === 'grabbed' && body.hold)
    te = now - body.hold.t0 < g.eyeStartMs ? g.eyeStart : g.eye
  else if (body.state === 'falling') te = T.fall.eyeScale
  else if (body.state === 'perched')
    te = 1 + Math.min(T.anchor.eyeMax, Math.abs(body.windowSpeed) * T.anchor.eyePerSpeed)
  body.eyes += (te - body.eyes) * Math.min(1, dt / 0.08)
  if (body.emotionGaze) return

  // Regard : vitesse en l'air, curseur tenu, fenêtre qui bouge, curseur, sinon regard libre.
  const gz = body.gaze
  const speed = Math.hypot(body.vx, body.vy)
  const r = body.diameter / 2
  let tx: number
  let ty: number
  if (body.state === 'grabbed' && body.hold) {
    tx = clamp((body.hold.pointer.x - body.x) / 30, -1, 1)
    ty = T.gaze.grabUp
  } else if ((body.state === 'falling' || body.state === 'moving') && speed > T.speed.lookMin) {
    tx = body.vx / speed
    ty = body.vy / speed
  } else if (body.look && looking(body, now)) {
    const dx = body.look.x - body.x
    const dy = body.look.y - (body.y - r)
    const dist = Math.hypot(dx, dy) || 1
    const k = Math.min(1, dist / T.gaze.reach)
    tx = (dx / dist) * k
    ty = (dy / dist) * k
  } else if (body.roam.walk !== null) {
    tx = body.roam.dir * 0.9
    ty = 0.1
  } else if (body.state === 'perched' && Math.abs(body.windowSpeed) > 1) {
    tx = clamp(body.windowSpeed * T.anchor.gazePerSpeed, -1, 1)
    ty = -0.2
  } else if (body.pointer && now - body.pointerT < T.gaze.idleAfterMs) {
    const dx = body.pointer.x - body.x
    const dy = body.pointer.y - (body.y - r)
    const dist = Math.hypot(dx, dy) || 1
    const k = Math.min(1, dist / T.gaze.reach)
    tx = (dx / dist) * k
    ty = (dy / dist) * k
  } else {
    if (Number.isNaN(gz.idleNext) || now > gz.idleNext) {
      gz.idle = {
        x: (body.random() * 2 - 1) * T.gaze.idleX,
        y: (body.random() * 2 - 1) * T.gaze.idleY
      }
      gz.idleNext = now + T.gaze.idleMinMs + body.random() * T.gaze.idleSpreadMs
    }
    tx = gz.idle.x
    ty = gz.idle.y
  }
  stepSpring(gz.x, tx, T.gaze.k, T.gaze.c, dt)
  stepSpring(gz.y, ty, T.gaze.k, T.gaze.c, dt)
}

function stepBlink(body: Body, now: number): void {
  if (body.state === 'asleep' || body.state === 'hidden') return
  const b = body.blink
  const bl = T.blink
  if (Number.isNaN(b.next)) b.next = now + bl.firstMin + body.random() * bl.firstSpread
  if (now >= b.next) {
    b.t0 = now
    b.double = body.random() < bl.doubleChance
    b.next = now + bl.minMs + body.random() * bl.spreadMs
  }
}

function stepHistory(body: Body, now: number, reduced: boolean): void {
  const s = body.state
  if (reduced || (s !== 'moving' && s !== 'falling' && s !== 'grabbed')) {
    body.hist.length = 0
    return
  }
  body.hist.push({ x: body.x, y: body.y, sy: body.shape.sy.x, t: now })
  while ((body.hist[0]?.t ?? now) < now - T.speed.trailHistoryMs) body.hist.shift()
}

/* ---------- Image ---------- */

function blinkCurve(e: number): number {
  const b = T.blink
  if (e < 0 || e > b.closeMs + b.holdMs + b.openMs) return 1
  if (e < b.closeMs) return 1 - (1 - b.closed) * EASES.out.f(e / b.closeMs, b.closeMs)
  if (e < b.closeMs + b.holdMs) return b.closed
  const u = (e - b.closeMs - b.holdMs) / b.openMs
  return b.closed + (1 - b.closed) * EASES.out.f(u, b.openMs)
}

function blinkValue(body: Body, now: number): number {
  const e = now - body.blink.t0
  const f = blinkCurve(e)
  return body.blink.double ? Math.min(f, blinkCurve(e - T.blink.doubleGapMs)) : f
}

function applyOverlay(target: Pose, over: Partial<Pose>): void {
  for (const k of Object.keys(over) as (keyof Pose)[]) {
    const v = over[k]
    if (v !== undefined) target[k] = v
  }
}

// Surcouche d'émotion, fondue avec la précédente juste après un changement. x/y = décalages.
function emotionLayer(body: Body, now: number, reduced: boolean, r: number): Pose {
  const out: Pose = { ...BASE_POSE, x: 0, y: 0 }
  applyOverlay(out, emotionPose(body.emotion, now - body.emotionT0, reduced, r).pose)
  const prev = body.prevEmotion
  const ms = EMOTION_LOOPS[body.emotion] ? T.emotion.blendLoopMs : T.emotion.blendOnceMs
  const t = now - body.emotionT0
  if (!prev || t >= ms) return out
  const old: Pose = { ...BASE_POSE, x: 0, y: 0 }
  applyOverlay(old, emotionPose(prev, now - body.prevEmotionT0, reduced, r).pose)
  const u = EASES.out.f(clamp(t / ms, 0, 1), ms)
  for (const k of POSE_KEYS) out[k] = old[k] + (out[k] - old[k]) * u
  return out
}

// Opacité, échelle et yeux des fondus (Caché, apparition, déplacement en mouvement réduit).
function fadeLook(
  body: Body,
  now: number,
  reduced: boolean
): { op: number; sc: number; eye: number } {
  const h = T.hide
  let op = 1
  let sc = 1
  let eye = 1
  if (body.state === 'hidden') {
    const e = EASES.out.f(clamp((now - body.hideT0) / h.outMs, 0, 1), h.outMs)
    op = 1 - e
    sc = reduced ? 1 : 1 - (1 - h.scale) * e
    eye = 1 - (1 - h.eye) * e
  } else if (body.appearT0 !== null) {
    const t = now - body.appearT0
    op = EASES.out.f(clamp(t / h.inMs, 0, 1), h.inMs)
    sc =
      reduced || !body.appearScale
        ? 1
        : h.scale + (1 - h.scale) * EASES.spring.f(clamp(t / h.scaleInMs, 0, 1), h.scaleInMs)
    eye = h.eye + (1 - h.eye) * EASES.out.f(clamp(t / h.eyeInMs, 0, 1), h.eyeInMs)
  }
  const m = body.move
  if (body.state === 'moving' && m && m.kind === 'fade') op *= sampleTrack(T.fade.op, now - m.t0)
  return { op, sc, eye }
}

function airborne(body: Body, now: number): boolean {
  if (body.state === 'falling' || body.state === 'grabbed') return true
  const m = body.move
  return body.state === 'moving' && !!m && m.kind !== 'fade' && now - m.t0 >= m.prep
}

// Endormi après l'entrée : image figée (même résultat quel que soit now).
function frozenTime(body: Body, now: number): number {
  if (body.state !== 'asleep') return now
  return Math.min(now, body.sleepT0 + T.sleep.entryMs)
}

export function figure(body: Body, at: number, diameter: number, reduced: boolean): Figure {
  const now = frozenTime(body, at)
  const r = diameter / 2
  const pose = emotionLayer(body, now, reduced, r)
  pose.x += body.x
  pose.y += body.y

  // Déformation physique : ressorts, puis retard de l'accrochage (simDrag).
  let sx = pose.sx * body.shape.sx.x
  let sy = pose.sy * body.shape.sy.x
  let rot = pose.rot + body.shape.rot.x
  const p = body.platform
  const a = body.anchor
  if (!reduced && p && a && (body.state === 'perched' || body.state === 'asleep')) {
    const lag = p.left + a.offset - body.spot.x
    const w = 1 + Math.min(T.anchor.squashMax, Math.abs(lag) * T.anchor.squash)
    sx *= w
    sy /= w
    rot += clamp(-lag * T.anchor.tilt, -T.anchor.tiltMax, T.anchor.tiltMax)
  }
  if (body.roam.walk !== null) {
    // Petits pas : il se dandine et se penche un peu vers l'avant.
    const step = Math.sin((body.roam.px / T.roam.stepPx) * Math.PI)
    pose.y -= Math.abs(step) * T.roam.lift * r
    rot += step * T.roam.waddle + body.roam.dir * 3
  }
  if (reduced) {
    const k = T.reduced.scale
    sx = clamp(sx, 1 - k, 1 + k)
    sy = clamp(sy, 1 - k, 1 + k)
    rot = 0
  }
  pose.sx = sx
  pose.sy = sy
  pose.rot = rot
  pose.piv = body.state === 'grabbed' || body.emotion === 'flip' ? 0 : 1 // salto : sur son centre

  const look = fadeLook(body, now, reduced)
  pose.op *= look.op
  pose.sc *= look.sc
  pose.eyeOpen *= look.eye

  // Yeux : échelle physique, clignement, regard.
  pose.eyeScale *= body.eyes
  const shut = pose.eyeArc + pose.eyeLine + pose.eyeCross >= 0.3
  if (body.state !== 'asleep' && body.state !== 'hidden' && !shut)
    pose.eyeOpen *= blinkValue(body, now)
  if (!body.emotionGaze) {
    pose.gx = clamp(body.gaze.x.x, -T.gaze.max, T.gaze.max)
    pose.gy = clamp(body.gaze.y.x, -T.gaze.max, T.gaze.max)
  }

  // Lumière : vol, prise, impact.
  const air = airborne(body, now)
  if (air && body.state === 'moving' && body.move?.kind === 'flight') {
    pose.halo += T.flight.halo
    pose.haloScale *= reduced ? 1 : T.flight.haloScale
  }
  if (body.state === 'grabbed') pose.halo += T.grab.halo
  pose.halo += T.fall.impactHalo * Math.exp(-Math.max(0, now - body.flashT) / T.fall.impactHaloMs)

  // Vitesse : étirement et traînée (jamais en mouvement réduit).
  const sp = T.speed
  const speed = Math.hypot(body.vx, body.vy)
  let stretch: Figure['stretch'] = null
  const trail: TrailDot[] = []
  if (!reduced && air) {
    if (speed > sp.stretchMin) {
      const k = clamp(speed / sp.stretchFull, 0, 1)
      stretch = {
        angle: Math.atan2(body.vy, body.vx),
        along: 1 + sp.stretchAlong * k,
        across: 1 - sp.stretchAcross * k
      }
    }
    const st = clamp((speed - sp.trailMin) / (sp.trailFull - sp.trailMin), 0, 1)
    if (st > 0 && body.hist.length) {
      for (let k = sp.trailCount; k >= 1; k--) {
        const want = now - sp.trailStepMs * k
        let best: HistoryDot | null = null
        for (const h of body.hist)
          if (!best || Math.abs(h.t - want) < Math.abs(best.t - want)) best = h
        if (best)
          trail.push({
            x: best.x,
            y: best.y,
            sy: best.sy,
            s: 0.9 - k * 0.07,
            a: st * sp.trailAlpha * (1 - k / (sp.trailCount + 1))
          })
      }
    }
  }

  const fx = FX_OF[body.emotion]
  return {
    pose,
    radius: r,
    trail,
    stretch,
    ...groundOf(body),
    zzz: body.state === 'asleep' ? now - body.sleepT0 : null,
    ...(fx && !reduced ? { fx: { kind: fx, t: at - body.emotionT0 } } : {})
  }
}

// Bord sous lui, pour l'ombre : posé, ou au départ et à l'arrivée d'un saut. Tenu : rien.
function groundOf(body: Body): { ground?: number } {
  if (body.state === 'grabbed' || body.state === 'hidden') return {}
  const on = body.platform ?? platformBelow(body.world.platforms, body.x, body.y - 1)
  return on ? { ground: on.y } : {}
}

/* ---------- Fréquence d'images ---------- */

function springIdle(s: SpringState, target: number): boolean {
  return Math.abs(s.x - target) < T.shape.restEps && Math.abs(s.v) < T.shape.restSpeed
}

// Au repos seule la respiration bouge (2 px/s au plus) : 15 images/s ne se voient pas. Le temps
// d'un clignement ou d'un regard qui se déplace : 30.
export const REST_FPS = 15
export type Fps = 0 | typeof REST_FPS | 30 | 60

export function frameRate(body: Body, now: number): Fps {
  switch (body.state) {
    case 'hidden':
      return now - body.hideT0 < T.hide.outMs ? 60 : 0
    case 'asleep':
      return now - body.sleepT0 < T.sleep.entryMs || settling(body) ? 60 : 0
    case 'moving':
    case 'falling':
    case 'grabbed':
      return 60
    case 'perched':
      break
  }
  if (!EMOTION_LOOPS[body.emotion]) return 60
  if (body.prevEmotion && now - body.emotionT0 < T.emotion.blendLoopMs) return 60
  if (body.appearT0 !== null || body.roam.walk !== null || settling(body)) return 60
  return body.emotion === 'neutral' && eyesStill(body, now) ? REST_FPS : 30
}

function eyesStill(body: Body, now: number): boolean {
  const b = T.blink
  const blinkMs = b.closeMs + b.holdMs + b.openMs + (body.blink.double ? b.doubleGapMs : 0)
  const { x, y } = body.gaze
  return (
    now - body.blink.t0 > blinkMs &&
    Math.hypot(x.v, y.v) < T.gaze.restSpeed &&
    Math.abs(body.eyes - 1) < T.shape.restEps
  )
}

// Fenêtre portée qui bouge, glissade, ressort pas encore au repos.
function settling(body: Body): boolean {
  if (body.slide !== 0 || Math.abs(body.windowSpeed) > 1) return true
  const s = body.shape
  if (!springIdle(s.sx, 1) || !springIdle(s.sy, 1) || !springIdle(s.rot, 0)) return true
  const p = body.platform
  const a = body.anchor
  if (!p || !a) return false
  const off = Math.abs(body.spot.x - (p.left + a.offset))
  return off > T.shape.anchorRestPx || Math.abs(body.spot.v) > 5
}
