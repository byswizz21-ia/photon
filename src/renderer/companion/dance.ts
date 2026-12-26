// Danse sur la musique (V5 « Il vibe ») : rebond, penche, vrille, casque, aura spectre, notes.
// V7 : il enchaîne des figures (rebond, pas chassé, hochement, roulade, tour sur lui-même) et garde
// le tempo entre deux battements reconnus, au lieu de s'arrêter dès qu'il en manque un.
// Pur : lit une image d'écoute (groove.ts), modifie fig.pose et pose fig.groove. Tout passe par
// des ressorts : une image d'écoute qui saute ne fait jamais sauter le dessin.

import { GROOVE_BANDS, type GrooveFrame, type Mood } from './groove'
import type { Figure, GrooveNote } from './pose'
import { EASES, type SpringState, stepSpring } from './springs'
import { TUNING } from './tuning'

const G = TUNING.groove
const MOODS: readonly Mood[] = ['calm', 'groove', 'wild']
const PI2 = Math.PI * 2

export type Step = 'bounce' | 'shuffle' | 'nod' | 'roll' | 'spin'
const STEPS: Record<Mood, readonly Step[]> = {
  calm: ['bounce'], // le calme a son propre balancement
  groove: ['bounce', 'shuffle', 'nod', 'roll'],
  wild: ['bounce', 'shuffle', 'spin', 'roll']
}
// Part du rebond et de la penche gardée par chaque figure
const STYLE: Record<Step, { hop: number; tilt: number }> = {
  bounce: { hop: 1, tilt: 1 },
  shuffle: { hop: 0.7, tilt: 0.8 },
  nod: { hop: 0, tilt: 0.45 },
  roll: { hop: 0.25, tilt: 0 },
  spin: { hop: 1, tilt: 0.7 }
}
const STEP_NAMES = Object.keys(STYLE) as Step[]
const EPS = 0.002

export interface DanceInput {
  now: number // ms
  dt: number // s, ≤ 0,05
  frame: GrooveFrame | null // null : pas d'écoute (mouvement réduit, capture refusée)
  playing: boolean // musique de Photon : casque
  perched: boolean // posé (danse seulement posé ; endormi : casque seul)
  asleep: boolean
  quiet: boolean // bulle ouverte : danse à 30 %
  reduced: boolean // casque posé sans animation, rien d'autre
}

// drop : onde de choc ; hop : saut vers une fenêtre voisine
export interface DanceEvents {
  drop: boolean
  hop: boolean
}

// Note en vol : départ global et trajet, l'image est calculée à chaque dessin.
interface Note {
  t0: number
  x: number
  y: number
  dx: number // dérive latérale totale, px
  rise: number // montée totale, px
  wave: number // amplitude de l'ondulation, px
  size: number // px
  wob: number // phase de l'ondulation
  glyph: '♪' | '♫'
}

export interface Dance {
  random: () => number
  amount: SpringState // intensité de la danse 0..1
  phones: SpringState // casque 0..1
  phonesOn: boolean
  phonesLanded: boolean // écrasement du corps déjà joué pour ce casque
  hop: SpringState // hauteur du rebond, × R
  squash: SpringState // écrasement (positif = aplati)
  tilt: SpringState // inclinaison, degrés
  weights: Record<Mood, number> // fondu entre humeurs
  mood: Mood
  beatMs: number
  sway: number // phase du balancement calme 0..1
  side: number // penche : -1 gauche, 1 droite, 0 avant le 1er battement
  lastCount: number // compteur de battements déjà traité
  bass: number
  bands: number[]
  spin: number // radians
  notes: Note[]
  twistT0: number | null // début de la vrille du drop
  lastHop: number
  clock: number // battements écoulés : entier sur le battement, avance seul entre deux
  heardAt: number // dernier battement reconnu
  kickAt: number // dernier écrasement sur le temps
  step: Step
  stepAt: number // battement où la figure a commencé
  steps: Record<Step, number> // fondu entre figures
  slide: SpringState // décalage de côté, × R
  spin1: { t0: number; dir: number } | null // tour sur lui-même en cours
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const spring = (x = 0): SpringState => ({ x, v: 0 })
const idle = (s: SpringState, target: number): boolean =>
  Math.abs(s.x - target) < EPS && Math.abs(s.v) < 0.01

// random : hasard injectable (tests du saut vers une fenêtre).
export function createDance(random: () => number = Math.random): Dance {
  return {
    random,
    amount: spring(),
    phones: spring(),
    phonesOn: false,
    phonesLanded: true,
    hop: spring(),
    squash: spring(),
    tilt: spring(),
    weights: { calm: 0, groove: 1, wild: 0 },
    mood: 'groove',
    beatMs: 500,
    sway: 0,
    side: 0,
    lastCount: -1,
    bass: 0,
    bands: new Array<number>(GROOVE_BANDS).fill(0),
    spin: 0,
    notes: [],
    twistT0: null,
    lastHop: -Infinity,
    clock: 0,
    heardAt: -Infinity,
    kickAt: -Infinity,
    step: 'bounce',
    stepAt: 0,
    steps: { bounce: 1, shuffle: 0, nod: 0, roll: 0, spin: 0 },
    slide: spring(),
    spin1: null
  }
}

// Mouvement réduit : casque posé ou retiré d'un coup, tout le reste remis à zéro.
function settleReduced(d: Dance, playing: boolean): void {
  d.phones.x = playing ? 1 : 0
  d.phones.v = 0
  d.phonesOn = playing
  d.phonesLanded = true
  for (const s of [d.amount, d.hop, d.squash, d.tilt, d.slide]) {
    s.x = 0
    s.v = 0
  }
  d.bass = 0
  d.bands.fill(0)
  d.notes = []
  d.twistT0 = null
  d.spin1 = null
  d.side = 0
}

// Approche exponentielle : montée et descente à des vitesses différentes (1/s).
function follow(cur: number, target: number, rise: number, fall: number, dt: number): number {
  const rate = target > cur ? rise : fall
  return cur + (target - cur) * (1 - Math.exp(-rate * dt))
}

function spawnNote(d: Dance, fig: Figure, now: number): void {
  const p = fig.pose
  const R = fig.radius * p.sc
  const r = d.random
  const dir = r() < 0.5 ? -1 : 1
  d.notes.push({
    t0: now,
    x: p.x + dir * (0.45 + 0.4 * r()) * R,
    y: p.y - (1.8 + 0.3 * r()) * R * p.sy,
    dx: dir * (0.3 + 0.7 * r()) * G.noteDrift * R,
    rise: (0.85 + 0.3 * r()) * G.noteRise * R,
    wave: G.noteWave * R,
    size: (0.85 + 0.3 * r()) * G.noteSize * R,
    wob: r() * PI2,
    glyph: r() < 0.5 ? '♪' : '♫'
  })
}

// Gerbe du drop : notes en éventail depuis le haut de la tête.
function spawnFan(d: Dance, fig: Figure, now: number): void {
  const p = fig.pose
  const R = fig.radius * p.sc
  const n = G.dropNotes
  const fan = (G.dropFan * Math.PI) / 180
  for (let i = 0; i < n; i++) {
    const a = n > 1 ? -fan + (2 * fan * i) / (n - 1) : 0
    d.notes.push({
      t0: now,
      x: p.x + Math.sin(a) * 0.6 * R,
      y: p.y - 1.9 * R * p.sy,
      dx: Math.sin(a) * 2.4 * R,
      rise: (0.55 + 0.6 * Math.cos(a)) * G.noteRise * R,
      wave: 0.6 * G.noteWave * R,
      size: (0.9 + 0.25 * d.random()) * G.noteSize * R,
      wob: d.random() * PI2,
      glyph: i % 2 ? '♫' : '♪'
    })
  }
}

// Notes vivantes à l'instant now (les finies sont retirées).
function noteLooks(d: Dance, now: number): GrooveNote[] {
  d.notes = d.notes.filter((n) => now - n.t0 < G.noteLifeMs && now >= n.t0)
  return d.notes.map((n) => {
    const u = (now - n.t0) / G.noteLifeMs
    const e = 1 - (1 - u) * (1 - u)
    const w = n.wob + u * PI2 * 1.3
    return {
      x: n.x + n.dx * e + Math.sin(w) * n.wave,
      y: n.y - n.rise * e,
      size: n.size * (0.75 + 0.3 * Math.min(1, u * 3)),
      rot: Math.sin(w + 1) * 0.35,
      a: Math.min(1, u / 0.12) * (u > 0.55 ? (1 - u) / 0.45 : 1),
      glyph: n.glyph
    }
  })
}

export function dance(d: Dance, fig: Figure, input: DanceInput): DanceEvents {
  const events: DanceEvents = { drop: false, hop: false }
  const { now, frame } = input
  const dt = clamp(input.dt, 0, 0.05)
  const p = fig.pose
  const R = fig.radius * p.sc

  if (input.reduced) {
    settleReduced(d, input.playing)
    if (input.playing)
      fig.groove = { phones: 1, bass: 0, ring: 0, bands: d.bands, spin: 0, notes: [] }
    return events
  }

  // Casque : tombe en rebondissant quand la musique part, s'envole quand elle s'arrête.
  const on = input.playing
  if (on !== d.phonesOn) {
    d.phonesOn = on
    if (on) d.phonesLanded = false
  }
  if (on) stepSpring(d.phones, 1, G.phonesInK, G.phonesInC, dt)
  else stepSpring(d.phones, 0, G.phonesOutK, G.phonesOutC, dt)
  if (on && !d.phonesLanded && d.phones.x >= 1) {
    d.phonesLanded = true
    d.squash.v += G.phonesSquash
  }

  // Intensité : danse seulement posé, éveillé, musique entendue.
  const heard = frame !== null && !frame.silent
  const dancing = on && heard && input.perched && !input.asleep
  stepSpring(d.amount, dancing ? (input.quiet ? G.quiet : 1) : 0, G.fadeK, G.fadeC, dt)
  const k = clamp(d.amount.x, 0, 1)

  // Humeur et tempo : fondu doux d'une humeur à l'autre.
  if (frame) {
    d.mood = frame.mood
    d.beatMs = clamp(frame.beatMs, 300, 1000)
  }
  const mix = 1 - Math.exp((-dt * 1000) / G.moodMs)
  for (const m of MOODS) d.weights[m] += ((m === d.mood ? 1 : 0) - d.weights[m]) * mix
  const w = d.weights

  // Battement neuf (compté une seule fois même si la même image revient).
  const fresh = frame !== null && frame.count !== d.lastCount
  if (frame) d.lastCount = frame.count
  const beat = fresh && frame.beat && dancing
  const strength = frame ? clamp(frame.strength, 0, 1) : 0

  // Tempo gardé : l'horloge avance seule, chaque battement reconnu la recale sur le temps.
  const before = Math.floor(d.clock)
  if (beat) {
    if (now - d.heardAt > G.lostMs) d.stepAt = Math.round(d.clock) // la danse (re)commence
    d.clock = Math.round(d.clock)
    d.heardAt = now
  } else d.clock += (dt * 1000) / d.beatMs
  // Musique coupée : le geste en cours finit, c'est k qui l'éteint en douceur.
  const locked = now - d.heardAt < G.lostMs
  const count = Math.floor(d.clock)
  // Sur le temps : battement reconnu, ou deviné quand l'oreille en a manqué un.
  const onBeat = dancing && locked && (beat || count !== before) && now - d.kickAt > 0.5 * d.beatMs
  if (onBeat) d.kickAt = now

  // Figure suivante, jamais deux fois la même ; un changement d'humeur garde une figure permise.
  const allowed = STEPS[d.mood]
  if (onBeat && (count - d.stepAt >= G.stepBeats || !allowed.includes(d.step))) {
    const others = allowed.filter((s) => s !== d.step)
    d.step = others[Math.floor(d.random() * others.length)] ?? 'bounce'
    d.stepAt = count
  }
  const stepMix = 1 - Math.exp((-dt * 1000) / G.stepMs)
  let hopStyle = 0
  let tiltStyle = 0
  for (const s of STEP_NAMES) {
    d.steps[s] += ((s === d.step ? 1 : 0) - d.steps[s]) * stepMix
    hopStyle += d.steps[s] * STYLE[s].hop
    tiltStyle += d.steps[s] * STYLE[s].tilt
  }

  // Spectre et basse : montée vive, descente lente, retombent sans écoute.
  const src = heard && on ? frame.bands : null
  for (let i = 0; i < d.bands.length; i++)
    d.bands[i] = follow(d.bands[i] ?? 0, clamp(src?.[i] ?? 0, 0, 1), G.bandRise, G.bandFall, dt)
  d.bass = follow(d.bass, heard && on ? clamp(frame.bass, 0, 1) : 0, G.bandRise, G.bandFall, dt)
  d.spin = (d.spin + dt * (G.auraSpin + G.auraSpinBass * d.bass)) % PI2

  // Drop : grand saut, vrille, gerbe de notes (pas bulle ouverte).
  if (!input.perched || input.asleep) d.twistT0 = null
  if (fresh && frame.drop && dancing && !input.quiet && d.twistT0 === null) {
    d.twistT0 = now
    d.squash.v += G.dropSquash
    spawnFan(d, fig, now)
    events.drop = true
  }
  let twist = 0
  let air = 0
  let spinAir = 0
  if (d.twistT0 !== null) {
    const u = (now - d.twistT0) / G.dropMs
    if (u >= 1 || u < 0) {
      d.twistT0 = null
      d.squash.v += G.dropSquash // atterrissage
    } else {
      twist = 360 * EASES.glide.f(u, G.dropMs)
      air = 4 * u * (1 - u)
    }
  }

  // Penche alternée et écrasement à chaque battement (atterrissage du rebond).
  if (onBeat) {
    d.side = count % 2 === 0 ? -1 : 1
    const kick = w.calm * 0.3 + w.groove * G.groove.squash + w.wild * G.wild.squash
    d.squash.v += k * kick * (0.6 + 0.4 * strength) * (1 + G.nod * d.steps.nod)
    // Tour sur lui-même, un temps sur quatre
    if (d.step === 'spin' && (count - d.stepAt) % 4 === 0 && !input.quiet && d.twistT0 === null)
      d.spin1 = { t0: now, dir: d.side }
  }
  if (!dancing || d.twistT0 !== null) d.spin1 = null
  if (d.spin1) {
    const u = (now - d.spin1.t0) / d.beatMs
    if (u >= 1) d.spin1 = null
    else {
      twist = 360 * d.spin1.dir * EASES.glide.f(u, d.beatMs)
      spinAir = 4 * u * (1 - u)
    }
  }

  // Notes sur les battements forts (pas bulle ouverte).
  if (beat && strength >= G.noteStrength && k > 0.5) {
    const n =
      d.mood === 'wild'
        ? G.notesWild
        : d.mood === 'groove'
          ? G.notesGroove
          : d.random() < G.notesCalmChance
            ? 1
            : 0
    for (let i = 0; i < n; i++) spawnNote(d, fig, now)
    if (d.notes.length > G.noteMax) d.notes.splice(0, d.notes.length - G.noteMax)
  }

  // Saut vers une fenêtre voisine : fou, battement fort, au plus un toutes les 20 s.
  if (
    beat &&
    d.mood === 'wild' &&
    strength >= G.hopStrength &&
    !input.quiet &&
    k > 0.9 &&
    d.twistT0 === null &&
    now - d.lastHop >= G.hopEveryMs &&
    d.random() < G.hopChance
  ) {
    d.lastHop = now
    events.hop = true
  }

  // Rebond : en l'air entre deux battements, au sol sur le battement.
  const phase = locked ? d.clock - count : 1
  const accent = 1 + (count % 4 === 0 ? G.accent : 0)
  const hopAmp = (w.groove * G.groove.hop + w.wild * G.wild.hop) * hopStyle * accent
  stepSpring(d.hop, k * hopAmp * 4 * phase * (1 - phase), G.hopK, G.hopC, dt)
  stepSpring(d.squash, 0, G.squashK, G.squashC, dt)

  // Inclinaison : penche du battement (vive en fou), balancement calme sur 2 battements.
  const tiltAmp = (w.groove * G.groove.tilt + w.wild * G.wild.tilt) * tiltStyle
  const wild = clamp(w.wild, 0, 1)
  const tk = G.tiltK + (G.wild.tiltK - G.tiltK) * wild
  const tc = G.tiltC + (G.wild.tiltC - G.tiltC) * wild
  stepSpring(d.tilt, k * d.side * tiltAmp, tk, tc, dt)
  d.sway = (d.sway + (dt * 1000) / (2 * d.beatMs)) % 1
  const sway = Math.sin(d.sway * PI2)

  // De côté : pas chassé sur chaque temps, roulade sur quatre (il roule sans glisser).
  const lively = locked ? k * (1 - w.calm) : 0
  const roll = d.steps.roll * G.roll * Math.sin((d.clock * Math.PI) / 2)
  const shuffle = d.steps.shuffle * G.shuffle * d.side
  stepSpring(d.slide, lively * (roll + shuffle), G.slideK, G.slideC, dt)
  const rolled = d.slide.x * d.steps.roll * (180 / Math.PI)

  // Pose : hauteur, forme, inclinaison.
  p.y -= (d.hop.x + G.dropHop * air + G.spinHop * spinAir) * R
  p.x += d.slide.x * R
  const s = clamp(d.squash.x, -G.squashMax, G.squashMax)
  const breathe = 1 + k * w.calm * G.calm.breathe * Math.sin(d.sway * PI2 * 2)
  const stretch = 1 + G.dropStretch * air
  p.sy *= (1 - s) * breathe * stretch
  p.sx *= (1 + s * G.squashWiden) / breathe / Math.sqrt(stretch)
  const lean = d.tilt.x + k * w.calm * G.calm.sway * sway
  const turn = twist + rolled
  if (turn !== 0 && p.piv) {
    // Vrille ou roulade autour du centre : même image qu'une inclinaison autour du point de contact.
    const th = ((p.rot + lean) * Math.PI) / 180
    p.x += R * p.sy * Math.sin(th)
    p.y += R * p.sy * (1 - Math.cos(th))
    p.piv = 0
  }
  p.rot += lean + turn

  // Yeux : ^ ^ en groove et en fou, fermés doux en calme ; regard qui suit la penche.
  // Hochement : yeux fermés, il est dedans. Roulade : yeux ouverts, on les voit tourner.
  const chill = (1 - w.calm) * d.steps.nod
  p.eyeArc = p.eyeArc * (1 - k) + k * (1 - w.calm) * (1 - d.steps.nod) * (1 - d.steps.roll)
  p.eyeLine = p.eyeLine * (1 - k) + k * (w.calm + chill)
  p.eyeCross *= 1 - k
  const gaze = w.calm * G.calm.gaze + w.groove * G.groove.gaze + w.wild * G.wild.gaze
  const look = w.calm * sway + (1 - w.calm) * clamp(d.tilt.x / Math.max(1, tiltAmp), -1, 1)
  p.gx = p.gx * (1 - k) + k * gaze * look
  // Hochement : la tête plonge sur le temps et remonte jusqu'au suivant.
  p.gy += lively * d.steps.nod * G.nodDip * (1 - 2 * phase)

  // Halo qui pompe sur la basse, éclat pendant le drop.
  p.halo += k * d.bass * G.haloBass + G.dropHalo * air
  p.haloScale *= 1 + k * d.bass * G.haloScaleBass

  const notes = noteLooks(d, now)
  const phones = clamp(d.phones.x, 0, G.phonesMax)
  if (phones > EPS || k > EPS || notes.length > 0)
    fig.groove = { phones, bass: d.bass, ring: k, bands: d.bands, spin: d.spin, notes }
  return events
}

// Cadence de la danse : 60 images/s pour les gestes vifs (casque qui tombe ou s'envole, vrille du
// drop), 30 pour le reste (rebond, penche, aura, notes). 0 : casque posé et immobile, rien à
// animer (la musique décide déjà de la cadence).
export function danceRate(d: Dance): 0 | 30 | 60 {
  if (d.twistT0 !== null || d.spin1 !== null || !idle(d.phones, d.phonesOn ? 1 : 0)) return 60
  const moving =
    d.amount.x > EPS ||
    !idle(d.amount, 0) ||
    !idle(d.hop, 0) ||
    !idle(d.squash, 0) ||
    !idle(d.tilt, 0) ||
    !idle(d.slide, 0) ||
    d.notes.length > 0
  return moving ? 30 : 0
}

// Rectangle global dessiné en plus par le groove (aura, casque, notes) ; null sans groove.
export function grooveBounds(
  fig: Figure
): { x1: number; y1: number; x2: number; y2: number } | null {
  const g = fig.groove
  if (!g) return null
  const p = fig.pose
  const R = fig.radius * p.sc
  const cx = p.x
  const cy = p.y - R * p.sy
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  const add = (x: number, y: number, r: number): void => {
    x1 = Math.min(x1, x - r)
    y1 = Math.min(y1, y - r)
    x2 = Math.max(x2, x + r)
    y2 = Math.max(y2, y + r)
  }
  if (g.ring > 0.004) add(cx, cy, (G.auraRadius + G.barMin + G.barGain + G.barWidth) * R)
  if (g.phones > EPS) {
    // Centre du corps après l'inclinaison (autour du point de contact si piv), puis cercle
    // qui contient le casque même s'il descend encore.
    const th = (p.rot * Math.PI) / 180
    const ox = p.piv ? R * p.sy * Math.sin(th) : 0
    const oy = p.piv ? R * p.sy * (1 - Math.cos(th)) : 0
    const drop = Math.max(0, 1 - g.phones) * G.phonesDrop
    const st = fig.stretch ? Math.max(fig.stretch.along, fig.stretch.across) : 1
    add(cx + ox, cy + oy, Math.hypot(1.35, 1.35 + drop) * R * Math.max(p.sx, p.sy) * st)
  }
  for (const n of g.notes) add(n.x, n.y, n.size)
  return x1 === Infinity ? null : { x1, y1, x2, y2 }
}
