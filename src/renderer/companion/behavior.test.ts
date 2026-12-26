import { describe, expect, test } from 'vitest'
import type { CompanionScreen, CompanionWorld, Platform } from '../../shared/api'
import {
  choosePlatform,
  createBody,
  drag,
  figure,
  frameRate,
  REST_FPS,
  gesture,
  grab,
  haloBox,
  hitTest,
  hide,
  listen,
  nearestPlatform,
  pet,
  sleep,
  release,
  setEmotion,
  snapshot,
  step,
  startTag,
  summon,
  tagged,
  type Body
} from './behavior'
import { TUNING } from './tuning'

const D = 40
const DT = 1 / 60

const screen = (id: number, x: number, busy = false): CompanionScreen => ({
  id,
  area: { x, y: 0, width: 1920, height: 1040 },
  busy
})

const floor = (s: CompanionScreen): Platform => ({
  id: `sol:${s.id}`,
  win: null,
  x1: s.area.x,
  x2: s.area.x + s.area.width,
  y: s.area.y + s.area.height,
  left: s.area.x,
  screen: s.id
})

const win = (handle: string, x: number, y: number, w: number, screenId = 1): Platform => ({
  id: handle,
  win: handle,
  x1: x,
  x2: x + w,
  y,
  left: x,
  screen: screenId
})

interface WorldOptions {
  screens?: CompanionScreen[]
  active?: string | null
  cursor?: { x: number; y: number }
  time?: number
}

// Monde comme le main l'envoie : plateformes des fenêtres puis sols, rien sur un écran busy.
function world(platforms: Platform[], o: WorldOptions = {}): CompanionWorld {
  const screens = o.screens ?? [screen(1, 0)]
  const busy = new Set(screens.filter((s) => s.busy).map((s) => s.id))
  return {
    screens,
    platforms: [...platforms, ...screens.map(floor)].filter((p) => !busy.has(p.screen)),
    active: o.active ?? null,
    cursor: o.cursor ?? { x: 960, y: 520 },
    time: o.time ?? 0
  }
}

// Tirage pseudo-aléatoire reproductible (mulberry32).
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Sim {
  body: Body
  now: number
  world: CompanionWorld
  pointer: { x: number; y: number } | null
  reduced: boolean
}

function sim(w: CompanionWorld, now = 1000, reduced = false): Sim {
  const body = createBody(null, w, D, now, reduced)
  body.random = seeded(7)
  return { body, now, world: w, pointer: null, reduced }
}

// Simulation d'un corps arrivé d'un autre calque.
function adopt(s: Sim, body: Body): Sim {
  body.random = seeded(9)
  return { body, now: s.now, world: s.world, pointer: s.pointer, reduced: s.reduced }
}

// Avance de seconds secondes à 60 images/s ; until arrête plus tôt.
function run(s: Sim, seconds: number, until?: (b: Body) => boolean): void {
  const n = Math.round(seconds / DT)
  for (let i = 0; i < n; i++) {
    s.now += DT * 1000
    step(s.body, {
      now: s.now,
      dt: DT,
      world: s.world,
      pointer: s.pointer,
      diameter: D,
      reduced: s.reduced
    })
    if (until?.(s.body)) return
  }
}

// Change de monde (nouvel objet, comme une nouvelle lecture du main).
function setWorld(s: Sim, platforms: Platform[], o: WorldOptions = {}): void {
  s.world = world(platforms, { ...o, time: s.now })
}

describe('choosePlatform', () => {
  const A = win('A', 100, 400, 500)
  const B = win('B', 900, 300, 600)

  test('la fenêtre active si son bord est visible', () => {
    expect(choosePlatform(world([A, B], { active: 'B' }), 200, 400, D)?.id).toBe('B')
  })

  test('active couverte : la plateforme visible la plus proche', () => {
    expect(choosePlatform(world([A, B], { active: 'C' }), 200, 400, D)?.id).toBe('A')
    expect(choosePlatform(world([A, B], { active: 'C' }), 1400, 350, D)?.id).toBe('B')
  })

  test('aucune fenêtre : le sol', () => {
    expect(choosePlatform(world([]), 200, 400, D)?.id).toBe('sol:1')
  })

  test('un écran busy est exclu', () => {
    const screens = [screen(1, 0, true), screen(2, 1920)]
    const C = win('C', 2200, 500, 400, 2)
    // Le monde garde ici A (écran busy) pour vérifier que choosePlatform l'écarte aussi.
    const w: CompanionWorld = { ...world([C], { screens }), active: 'A' }
    w.platforms.unshift(A)
    expect(choosePlatform(w, 200, 400, D)?.id).toBe('C')
    expect(choosePlatform(world([], { screens }), 200, 400, D)?.id).toBe('sol:2')
  })

  test('rien de libre : null', () => {
    expect(choosePlatform(world([], { screens: [screen(1, 0, true)] }), 0, 0, D)).toBeNull()
  })
})

describe('corps', () => {
  test('apparaît posé sur la fenêtre active', () => {
    const s = sim(world([win('A', 100, 400, 500)], { active: 'A' }))
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('A')
    expect(s.body.y).toBe(400)
    expect(figure(s.body, s.now, D, false).pose.op).toBeLessThan(0.05) // fondu d'entrée
    run(s, 1)
    expect(figure(s.body, s.now, D, false).pose.op).toBeCloseTo(1)
  })

  test('fenêtre portée qui disparaît : chute puis posé plus bas', () => {
    const A = win('A', 300, 300, 400)
    const B = win('B', 100, 700, 900)
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [B], { active: 'A' })
    run(s, DT)
    expect(s.body.state).toBe('falling')
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('B')
    expect(s.body.y).toBe(700)
  })

  test('un monde en retard ne le fait pas tomber', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    run(s, 2) // même monde pendant 2 s
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('A')
  })

  test('fenêtre active qui change : se déplace puis posé sur elle', () => {
    const A = win('A', 100, 500, 400)
    const B = win('B', 600, 420, 500)
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [A, B], { active: 'B' })
    run(s, DT)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('B')
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
    expect(s.body.y).toBe(420)
    expect(s.body.x).toBeGreaterThanOrEqual(600)
    expect(s.body.x).toBeLessThanOrEqual(1100)
  })

  test('fenêtre loin : vole et arrive quand même', () => {
    const A = win('A', 100, 900, 300)
    const B = win('B', 1500, 150, 300)
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [A, B], { active: 'B' })
    run(s, 4, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
  })

  test('fenêtre portée déplacée : reste accroché à la même place', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    run(s, 0.5)
    const offset = s.body.x - 300
    for (let i = 1; i <= 20; i++) {
      setWorld(s, [win('A', 300 + i * 10, 300, 400)], { active: 'A' })
      run(s, 0.033)
    }
    expect(s.body.state).toBe('perched')
    expect(frameRate(s.body, s.now)).toBe(60)
    run(s, 3)
    expect(s.body.x).toBeCloseTo(500 + offset, 0)
  })

  test('partie couverte : se décale sur la partie visible de sa fenêtre', () => {
    const s = sim(world([win('A', 300, 300, 600)], { active: 'A' }))
    run(s, 0.5)
    const x = s.body.x
    // Une fenêtre couvre le bord autour de lui : il ne reste que la partie gauche.
    const left: Platform = { ...win('A', 300, 300, 600), x2: x - 200 }
    setWorld(s, [left], { active: 'A' })
    run(s, DT)
    expect(s.body.state).toBe('moving')
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('A')
    expect(s.body.x).toBeLessThanOrEqual(x - 200)
    expect(s.body.y).toBe(300)
  })

  test('écran busy : caché, puis revient à la fin', () => {
    const A = win('A', 300, 300, 400)
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [A], { active: 'A', screens: [screen(1, 0, true)] })
    run(s, DT)
    expect(s.body.state).toBe('hidden')
    expect(hitTest(s.body, s.body.x, s.body.y - D / 2, D)).toBe(false)
    run(s, 1)
    expect(frameRate(s.body, s.now)).toBe(0)
    expect(figure(s.body, s.now, D, false).pose.op).toBeCloseTo(0)
    setWorld(s, [A], { active: 'A' })
    run(s, DT)
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('A')
  })

  test('caché une heure', () => {
    const A = win('A', 300, 300, 400)
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.2)
    hide(s.body, s.now + 1000, s.now)
    run(s, 0.5)
    expect(s.body.state).toBe('hidden')
    run(s, 1)
    expect(s.body.state).toBe('perched')
    expect(s.body.hiddenUntil).toBeNull()
  })

  test('attrapé, porté, relâché : chute à la vitesse du geste', () => {
    const s = sim(world([win('A', 300, 600, 600)], { active: 'A' }))
    run(s, 0.5)
    const cx = s.body.x
    const cy = s.body.y - D / 2
    expect(hitTest(s.body, cx, cy, D)).toBe(true)
    grab(s.body, cx, cy, s.now)
    expect(s.body.state).toBe('grabbed')
    // Monte puis lance vers la droite : 20 px par image.
    for (let i = 1; i <= 12; i++) {
      run(s, DT)
      s.pointer = { x: cx + i * 20, y: cy - 200 }
      drag(s.body, s.pointer.x, s.pointer.y, s.now)
    }
    run(s, DT) // le relâché arrive une image après le dernier mouvement
    expect(s.body.state).toBe('grabbed')
    expect(s.body.x).toBeGreaterThan(cx)
    release(s.body, s.now)
    expect(s.body.state).toBe('falling')
    expect(s.body.vx).toBeGreaterThan(1000)
    expect(s.body.vx).toBeLessThanOrEqual(TUNING.grab.throwMax)
    expect(Math.abs(s.body.vy)).toBeLessThan(50)
    run(s, 5, (b) => b.state === 'perched' && b.slide === 0)
    expect(s.body.state).toBe('perched')
  })

  test('lancé contre le bord : reste dans les écrans', () => {
    const s = sim(world([], {}))
    run(s, 0.5)
    grab(s.body, s.body.x, s.body.y - D / 2, s.now)
    s.body.hold?.samples.push({ x: s.body.x + 5000, y: s.body.y - 3000, t: s.now + 40 })
    s.now += 40
    release(s.body, s.now)
    for (let i = 0; i < 300; i++) {
      run(s, DT)
      expect(s.body.x).toBeGreaterThanOrEqual(0)
      expect(s.body.x).toBeLessThanOrEqual(1920)
      expect(s.body.y - D).toBeGreaterThanOrEqual(-1)
    }
  })

  test('2 min sans souris : endormi ; la souris bouge : réveil surpris', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    s.pointer = { x: 10, y: 10 }
    run(s, 119)
    expect(s.body.state).toBe('perched')
    run(s, 2)
    expect(s.body.state).toBe('asleep')
    expect(s.body.emotion).toBe('asleep')
    run(s, 3)
    expect(frameRate(s.body, s.now)).toBe(0)
    expect(figure(s.body, s.now, D, false).zzz).toBe(TUNING.sleep.entryMs)
    s.pointer = { x: 400, y: 200 }
    run(s, DT)
    expect(s.body.state).toBe('perched')
    expect(s.body.emotion).toBe('surprised')
    run(s, 2)
    expect(s.body.emotion).toBe('neutral')
  })

  test('au repos : 15 images/s, 30 le temps d’un clignement ou d’un regard', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    s.pointer = { x: 10, y: 10 }
    run(s, 1)
    const rates = new Set<number>()
    let minEye = 1
    let minSy = 2
    let maxSy = 0
    for (let i = 0; i < 600; i++) {
      run(s, DT)
      const p = figure(s.body, s.now, D, false).pose
      const rate = frameRate(s.body, s.now)
      rates.add(rate)
      if (rate === REST_FPS) expect(p.eyeOpen).toBe(1) // jamais un clignement au ralenti
      minEye = Math.min(minEye, p.eyeOpen)
      minSy = Math.min(minSy, p.sy)
      maxSy = Math.max(maxSy, p.sy)
    }
    expect([...rates].sort()).toEqual([REST_FPS, 30])
    expect(minEye).toBeLessThan(0.5) // au moins un clignement en 10 s
    expect(minSy).toBeLessThan(0.99)
    expect(maxSy).toBeGreaterThan(1.01)
  })

  test('instantané et createBody : aller-retour', () => {
    const A = win('A', 300, 300, 400)
    const w = world([A], { active: 'A' })
    const s = sim(w)
    run(s, 0.5)
    const snap = snapshot(s.body)
    const back = createBody(snap, s.world, D, s.now, false)
    expect(snapshot(back)).toEqual(snap)

    hide(s.body, s.now + 60_000, s.now)
    const hidden = snapshot(s.body)
    expect(snapshot(createBody(hidden, s.world, D, s.now, false))).toEqual(hidden)

    const falling = { ...snap, state: 'falling' as const, perch: null, y: 100, vx: 50, vy: 200 }
    const f = createBody(falling, s.world, D, s.now, false)
    expect(snapshot(f)).toEqual(falling)
  })
})

describe('sommeil', () => {
  test('endormi : suit sa fenêtre qui bouge, 60 images/s le temps qu’elle bouge, 0 ensuite', () => {
    const B = win('B', 100, 700, 900)
    const s = sim(world([win('A', 300, 300, 400), B], { active: 'A' }))
    s.pointer = { x: 10, y: 10 }
    run(s, 0.5)
    sleep(s.body, s.now)
    run(s, 3.5)
    expect(s.body.state).toBe('asleep')
    expect(frameRate(s.body, s.now)).toBe(0)
    const offset = s.body.x - 300
    setWorld(s, [win('A', 400, 300, 400), B], { active: 'A' })
    run(s, DT)
    expect(s.body.state).toBe('asleep')
    expect(frameRate(s.body, s.now)).toBe(60)
    run(s, 1)
    setWorld(s, [win('A', 400, 300, 400), B], { active: 'A' }) // relu 1 s plus tard, arrêtée
    run(s, 3)
    expect(s.body.state).toBe('asleep')
    expect(s.body.x).toBeCloseTo(400 + offset, 1)
    expect(frameRate(s.body, s.now)).toBe(0)
    // La fenêtre disparaît : il tombe (et se réveille).
    setWorld(s, [B], { active: 'A' })
    run(s, DT)
    expect(s.body.state).toBe('falling')
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
  })

  test('endormi : se cache si son écran passe en plein écran', () => {
    const A = win('A', 300, 300, 400)
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    sleep(s.body, s.now)
    run(s, 3.5)
    setWorld(s, [A], { active: 'A', screens: [screen(1, 0, true)] })
    run(s, DT)
    expect(s.body.state).toBe('hidden')
  })

  test('endormi : image figée après l’endormissement', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    run(s, 0.5)
    sleep(s.body, s.now)
    run(s, 3.5)
    const before = figure(s.body, s.now, D, false)
    s.world = { ...s.world, cursor: { x: 0, y: 0 } } // un monde arrive, rien ne bouge
    run(s, 1.3)
    expect(figure(s.body, s.now + 777, D, false)).toEqual(before)
    expect(before.zzz).toBe(TUNING.sleep.entryMs)
  })
})

describe('lancer', () => {
  // Lance le corps vers la droite et attend qu'il soit posé.
  function throwRight(s: Sim): void {
    const cx = s.body.x
    const cy = s.body.y - D / 2
    grab(s.body, cx, cy, s.now)
    for (let i = 1; i <= 12; i++) {
      run(s, DT)
      s.pointer = { x: cx + 200 + i * 25, y: cy - 100 }
      drag(s.body, s.pointer.x, s.pointer.y, s.now)
    }
    run(s, DT)
    release(s.body, s.now)
    run(s, 6, (b) => b.state === 'perched' && b.slide === 0)
  }

  test('lancé au sol : y reste jusqu’au prochain changement de fenêtre active', () => {
    const A = win('A', 300, 300, 400)
    const B = win('B', 1300, 500, 400)
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    throwRight(s)
    expect(s.body.state).toBe('perched')
    const where = s.body.perch
    expect(where).not.toBe('A')
    setWorld(s, [A, B], { active: 'A' }) // même fenêtre active, relue
    run(s, 3)
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe(where)
    setWorld(s, [A, B], { active: 'B' })
    run(s, DT)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('B')
  })

  test('chute subie : retourne ensuite sur la fenêtre active', () => {
    const A = win('A', 300, 300, 400)
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [], { active: 'A' }) // A agrandie : plus de bord
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('sol:1')
    setWorld(s, [A], { active: 'A' }) // A restaurée, toujours active
    run(s, DT)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('A')
  })
})

describe('passage d’un calque à l’autre', () => {
  const A = win('A', 100, 900, 300)
  const B = win('B', 1500, 150, 300)

  function midFlight(): Sim {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    setWorld(s, [A, B], { active: 'B' })
    run(s, 0.8)
    expect(s.body.state).toBe('moving')
    return s
  }

  test('reprend le vol exactement là où il en était', () => {
    const s = midFlight()
    const snap = snapshot(s.body)
    const move = snap.move
    expect(move).toBeDefined()
    if (!move) return
    expect(Object.keys(move).length).toBeLessThanOrEqual(16)
    for (const v of Object.values(move)) {
      if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true)
      else expect(String(v).length).toBeLessThanOrEqual(16)
    }
    const json = JSON.parse(JSON.stringify(snap)) as typeof snap
    const t = adopt(s, createBody(json, s.world, D, s.now, false))
    expect(t.body.state).toBe('moving')
    expect(t.body.target).toBe('B')
    for (let i = 0; i < 30; i++) {
      run(s, DT)
      run(t, DT)
      expect(t.body.x).toBeCloseTo(s.body.x, 6)
      expect(t.body.y).toBeCloseTo(s.body.y, 6)
    }
    run(t, 3, (b) => b.state === 'perched')
    expect(t.body.perch).toBe('B')
  })

  test('move invalide : repli sans planter', () => {
    const s = midFlight()
    const snap = snapshot(s.body)
    if (!snap.move) throw new Error('move attendu')
    for (const move of [
      { ...snap.move, kind: 'teleport' },
      { ...snap.move, duration: Number.NaN },
      { ...snap.move, t0: Number.POSITIVE_INFINITY }
    ]) {
      const t = adopt(s, createBody({ ...snap, move }, s.world, D, s.now, false))
      expect(t.body.state).toBe('moving')
      run(t, 4, (b) => b.state === 'perched')
      expect(t.body.perch).toBe('B')
    }
  })

  test('arrivée par un autre calque : fondu entrant', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 1)
    const t = adopt(s, createBody(snapshot(s.body), s.world, D, s.now, false))
    expect(figure(t.body, t.now, D, false).pose.op).toBeLessThan(0.05)
    expect(figure(t.body, t.now, D, false).pose.sc).toBeLessThan(0.7)
    run(t, 0.6)
    expect(figure(t.body, t.now, D, false).pose.op).toBeCloseTo(1)
  })

  test('arrivée en pleine chute : aucun fondu, le passage reste continu', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 1)
    const falling = { ...snapshot(s.body), state: 'falling' as const, perch: null, y: 300 }
    const t = adopt(s, createBody(falling, s.world, D, s.now, false))
    expect(figure(t.body, t.now, D, false).pose.op).toBeCloseTo(1)
  })

  test('mouvement réduit : fondu sans grossir ni éclat', () => {
    const s = sim(world([A, B], { active: 'A' }), 1000, true)
    run(s, 1)
    const falling = { ...snapshot(s.body), state: 'falling' as const, perch: null, y: 300 }
    const t = adopt(s, createBody(falling, s.world, D, s.now, true))
    const first = figure(t.body, t.now, D, true).pose
    expect(first.op).toBeLessThan(0.05)
    expect(first.sc).toBe(1)
    let halo = 0
    for (let i = 0; i < 120; i++) {
      run(t, DT)
      halo = Math.max(halo, figure(t.body, t.now, D, true).pose.halo)
    }
    expect(t.body.state).toBe('perched')
    expect(halo).toBeLessThanOrEqual(0.6 + 1e-9)
  })
})

describe('nearestPlatform', () => {
  const A = win('A', 100, 400, 500)
  const B = win('B', 900, 300, 600)

  test('la plateforme la plus proche du curseur, active ou non', () => {
    expect(nearestPlatform(world([A, B], { active: 'A' }), 1200, 280, D)?.id).toBe('B')
    expect(nearestPlatform(world([A, B], { active: 'B' }), 300, 420, D)?.id).toBe('A')
  })

  test('curseur près du bas : le sol', () => {
    expect(nearestPlatform(world([A, B]), 300, 1000, D)?.id).toBe('sol:1')
  })

  test('mesurée au point le plus proche du segment', () => {
    // Curseur à droite de A, à sa hauteur : A (bord droit) est plus proche que B, plus haut.
    expect(nearestPlatform(world([A, B]), 700, 400, D)?.id).toBe('A')
  })

  test('écran en plein écran exclu ; rien de libre : null', () => {
    const screens = [screen(1, 0, true), screen(2, 1920)]
    const w: CompanionWorld = world([], { screens })
    w.platforms.unshift(A)
    expect(nearestPlatform(w, 300, 400, D)?.id).toBe('sol:2')
    expect(nearestPlatform(world([], { screens: [screen(1, 0, true)] }), 0, 0, D)).toBeNull()
  })
})

describe('bulle', () => {
  const A = win('A', 100, 500, 400)
  const B = win('B', 900, 300, 600)

  test('raccourci : vient sur la plateforme près du curseur et s’y pose', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    summon(s.body, 1200, 280, s.now)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('B')
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
    expect(s.body.x).toBeCloseTo(1200, 0)
  })

  test('raccourci : déjà là, ne bouge pas ; rien de libre, reste où il est', () => {
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    const x = s.body.x
    summon(s.body, x + 5, 480, s.now)
    expect(s.body.state).toBe('perched')
    s.world = world([], { screens: [screen(1, 0, true)] })
    run(s, DT) // son écran passe en plein écran : caché
    const before = s.body.x
    summon(s.body, 1500, 900, s.now)
    expect(s.body.x).toBe(before)
    expect(s.body.state).not.toBe('moving')
  })

  test('raccourci : endormi, il se réveille ; caché, il réapparaît', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    sleep(s.body, s.now)
    expect(s.body.state).toBe('asleep')
    summon(s.body, 1200, 280, s.now)
    expect(s.body.state).toBe('moving')
    run(s, 3, (b) => b.state === 'perched')
    hide(s.body, s.now + 3_600_000, s.now)
    run(s, 1)
    summon(s.body, 300, 480, s.now)
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('A')
    expect(s.body.hiddenUntil).toBeNull()
  })

  test('bulle ouverte : ne suit plus la fenêtre active et ne s’endort pas', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    listen(s.body, true, s.now)
    setWorld(s, [A, B], { active: 'B' })
    run(s, 1)
    expect(s.body.perch).toBe('A')
    s.pointer = { x: 10, y: 10 }
    run(s, 130)
    expect(s.body.state).toBe('perched')
    listen(s.body, false, s.now)
    setWorld(s, [A, B], { active: 'C' }) // la fenêtre d'avant reprend la main : il repart
    run(s, DT)
    setWorld(s, [A, B], { active: 'B' })
    run(s, 3, (b) => b.state === 'perched' && b.perch === 'B')
    expect(s.body.perch).toBe('B')
  })

  test('bulle ouverte sur un corps endormi : réveillé', () => {
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    sleep(s.body, s.now)
    listen(s.body, true, s.now)
    expect(s.body.state).toBe('perched')
    expect(s.body.emotion).toBe('surprised')
  })
})

describe('gestes de Claude', () => {
  const A = win('A', 100, 500, 400)
  const B = win('B', 900, 300, 600)
  const LOOK = TUNING.gesture.lookMs

  test('goto : vole vers la plateforme la plus proche du point et y reste', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    expect(gesture(s.body, { kind: 'goto', x: 1200, y: 280 }, s.now, 1)).toBe(true)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('B')
    expect(s.body.listening).toBe(false) // la bulle n'est pas ouverte pour autant
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
    expect(s.body.x).toBeCloseTo(1200, 0)
    run(s, 2) // la fenêtre active (A) ne le rappelle pas
    expect(s.body.perch).toBe('B')
    setWorld(s, [A, B], { active: 'B' })
    run(s, DT)
    setWorld(s, [A, B], { active: 'A' })
    run(s, 3, (b) => b.state === 'perched' && b.perch === 'A')
    expect(s.body.perch).toBe('A') // nouvelle fenêtre active : il la suit de nouveau
  })

  test('goto : point sur un autre écran, il reste sur celui du calque', () => {
    const C = win('C', 2200, 300, 500, 2)
    const w = world([A, B, C], { screens: [screen(1, 0), screen(2, 1920)], active: 'A' })
    const s = sim(w)
    run(s, 0.5)
    gesture(s.body, { kind: 'goto', x: 2400, y: 280 }, s.now, 1)
    const target = w.platforms.find((p) => p.id === s.body.target)
    expect(target?.screen).toBe(1)
    const t = sim(w)
    run(t, 0.5)
    gesture(t.body, { kind: 'goto', x: 2400, y: 280 }, t.now, null)
    expect(t.body.target).toBe('C') // sans écran imposé : partout
  })

  test('tenu à la souris : geste ignoré', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    grab(s.body, s.body.x, s.body.y - D / 2, s.now)
    expect(gesture(s.body, { kind: 'goto', x: 1200, y: 280 }, s.now, 1)).toBe(false)
    const rect = { x: 900, y: 300, width: 600, height: 400 }
    expect(gesture(s.body, { kind: 'point', rect }, s.now, 1)).toBe(false)
    expect(gesture(s.body, { kind: 'emotion', emotion: 'happy' }, s.now, 1)).toBe(false)
    expect(s.body.state).toBe('grabbed')
    expect(s.body.look).toBeNull()
    expect(s.body.emotion).toBe('surprised')
  })

  test('goto : caché, il apparaît ; endormi, il se réveille', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    hide(s.body, s.now + 3_600_000, s.now)
    run(s, 1)
    gesture(s.body, { kind: 'goto', x: 1200, y: 280 }, s.now, 1)
    expect(s.body.state).toBe('perched')
    expect(s.body.perch).toBe('B')
    expect(s.body.hiddenUntil).toBeNull()
    sleep(s.body, s.now)
    expect(s.body.state).toBe('asleep')
    gesture(s.body, { kind: 'goto', x: 300, y: 480 }, s.now, 1)
    expect(s.body.state).toBe('moving')
    expect(s.body.target).toBe('A')
  })

  test('point : va près de la zone et la regarde le temps du geste', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    setEmotion(s.body, 'thinking', s.now) // son regard d'émotion cède la place
    const rect = { x: 900, y: 300, width: 600, height: 400 } // la fenêtre B
    const t0 = s.now
    expect(gesture(s.body, { kind: 'point', rect }, s.now, 1)).toBe(true)
    expect(s.body.target).toBe('B')
    expect(s.body.look).toEqual({ x: 1200, y: 500, until: t0 + LOOK })
    run(s, 3, (b) => b.state === 'perched')
    expect(s.body.perch).toBe('B')
    s.pointer = { x: 0, y: 0 } // le curseur, en haut à gauche, ne le distrait pas
    run(s, 0.5)
    const fig = figure(s.body, s.now, D, false)
    expect(fig.pose.gy).toBeGreaterThan(0.8) // le centre de la zone est juste en dessous
    expect(Math.abs(fig.pose.gx)).toBeLessThan(0.2)
    run(s, (t0 + LOOK - s.now) / 1000 + 0.1)
    expect(s.body.look).toBeNull()
  })

  test('point : zone invalide, rien ne bouge', () => {
    const s = sim(world([A, B], { active: 'A' }))
    run(s, 0.5)
    const rect = { x: Number.NaN, y: 0, width: 10, height: 10 }
    expect(gesture(s.body, { kind: 'point', rect }, s.now, 1)).toBe(true)
    expect(s.body.state).toBe('perched')
    expect(s.body.look).toBeNull()
  })

  test('emotion : prise tout de suite, réveille ; inconnue sans effet', () => {
    const s = sim(world([A], { active: 'A' }))
    run(s, 0.5)
    gesture(s.body, { kind: 'emotion', emotion: 'worried' }, s.now, 1)
    expect(s.body.emotion).toBe('worried')
    sleep(s.body, s.now)
    gesture(s.body, { kind: 'emotion', emotion: 'happy' }, s.now, 1)
    expect(s.body.state).toBe('perched')
    expect(s.body.emotion).toBe('happy')
    const bad = { kind: 'emotion', emotion: 'asleep' } as unknown as Parameters<typeof gesture>[1]
    gesture(s.body, bad, s.now, 1)
    expect(s.body.emotion).toBe('happy')
  })
})

describe('haloBox', () => {
  const area = { x: 1920, y: 0, width: 1920, height: 1040 }
  const pad = TUNING.gesture.haloPad

  test('zone sur l’écran : coordonnées du calque, un peu plus grande', () => {
    expect(haloBox({ x: 2000, y: 100, width: 300, height: 200 }, area)).toEqual({
      x: 80 - pad,
      y: 100 - pad,
      width: 300 + 2 * pad,
      height: 200 + 2 * pad
    })
  })

  test('zone à cheval : dessinée ; hors de l’écran ou invalide : null', () => {
    expect(haloBox({ x: 1800, y: 100, width: 300, height: 200 }, area)?.x).toBe(-120 - pad)
    expect(haloBox({ x: 100, y: 100, width: 300, height: 200 }, area)).toBeNull()
    expect(haloBox({ x: 2000, y: 1100, width: 300, height: 200 }, area)).toBeNull()
    expect(haloBox({ x: 2000, y: 100, width: -5, height: 200 }, area)).toBeNull()
    expect(haloBox({ x: Infinity, y: 100, width: 5, height: 5 }, area)).toBeNull()
  })
})

describe('vie libre', () => {
  // Souris qui bouge un peu, loin de lui : il ne s'endort pas.
  function live(s: Sim, seconds: number, each: (b: Body) => void, roam = true): void {
    for (let i = 0; i < seconds * 60; i++) {
      s.now += 1000 / 60
      const pointer = { x: 1800 + (Math.floor(i / 60) % 2) * 10, y: 900 }
      const tick = { now: s.now, dt: DT, world: s.world, pointer, diameter: D, reduced: s.reduced }
      step(s.body, { ...tick, roam })
      each(s.body)
    }
  }
  const windows = (): CompanionWorld =>
    world([win('a', 200, 400, 700), win('b', 1000, 500, 500)], { active: 'a' })

  test('il marche, visite une autre fenêtre et reste toujours sur un bord', () => {
    const s = sim(windows())
    let walked = false
    const visited = new Set<string | null>()
    live(s, 900, (b) => {
      walked ||= b.roam.walk !== null
      if (b.state !== 'perched' || !b.platform) return
      visited.add(b.platform.win)
      expect(b.x).toBeGreaterThanOrEqual(b.platform.x1)
      expect(b.x).toBeLessThanOrEqual(b.platform.x2)
      expect(figure(b, s.now, D, false).ground).toBe(b.platform.y)
    })
    expect(walked).toBe(true)
    expect(visited.size).toBeGreaterThan(1)
  })

  test('en visite : la nouvelle fenêtre active le rappelle', () => {
    const s = sim(windows())
    live(s, 900, () => undefined)
    s.world = { ...windows(), active: 'b' }
    live(s, 4, () => undefined, false)
    expect(s.body.perch).toBe('b')
  })

  test('il ne saute que sur une fenêtre proche, jamais au sol ni à l’autre bout', () => {
    const screens = [screen(1, 0), screen(2, 1920), screen(3, 3840)]
    const wins = [win('a', 1000, 400, 800), win('b', 1950, 500, 600), win('loin', 4200, 400, 600)]
    const s = sim(world(wins, { screens, active: 'a' }))
    const seen = new Set<string | null>()
    let last = { x: s.body.x, y: s.body.y }
    let longest = 0
    live(s, 3000, (b) => {
      if (b.state !== 'perched') return
      seen.add(b.perch)
      longest = Math.max(longest, Math.hypot(b.x - last.x, b.y - last.y))
      last = { x: b.x, y: b.y }
    })
    expect([...seen].sort()).toEqual(['a', 'b'])
    // Au retour il peut avoir marché un peu : jamais plus que la largeur de la voisine en plus.
    expect(longest).toBeLessThan(450 + 600)
  })

  test('changement de calque : toujours en visite, il ne rentre pas aussitôt', () => {
    const screens = [screen(1, 0), screen(2, 1920)]
    const w = world([win('a', 200, 400, 700)], { screens, active: 'a' })
    const s = sim(w)
    const snap = { ...snapshot(s.body), perch: 'sol:2', x: 2500, y: 1040 }
    for (const away of [true, false]) {
      const body = createBody({ ...snap, away }, w, D, s.now, false)
      const t = { ...sim({ ...w }), body } // nouvelle lecture des fenêtres
      live(t, 3, () => undefined, false)
      expect(body.perch).toBe(away ? 'sol:2' : 'a')
    }
  })

  test('immobile : réglage coupé, bulle ouverte, mouvement réduit', () => {
    for (const mode of ['off', 'open', 'reduced']) {
      const s = sim(windows(), 1000, mode === 'reduced')
      if (mode === 'open') listen(s.body, true, s.now)
      const x = s.body.x
      live(s, 200, (b) => expect(b.roam.walk).toBeNull(), mode !== 'off')
      expect(s.body.x).toBeCloseTo(x, 3)
    }
  })

  test('posé à la main : il ne quitte pas sa place', () => {
    const s = sim(windows())
    s.body.stay = true
    const x = s.body.x
    live(s, 400, () => undefined)
    expect(s.body.x).toBeCloseTo(x, 3)
  })

  test('caresse : quelques allers-retours le rendent content, un passage non', () => {
    const s = sim(windows())
    for (let i = 0; i < 6; i++) pet(s.body, 500 + i * 5, s.now + i * 50)
    expect(s.body.emotion).toBe('neutral')
    for (let i = 0; i < 6; i++) pet(s.body, 500 + (i % 2) * 15, s.now + 400 + i * 100)
    expect(s.body.emotion).toBe('happy')
  })

  test('caressé encore : câlin ; secoué : tournis une fois posé', () => {
    const s = sim(windows())
    const rub = (): void => {
      for (let i = 0; i < 6; i++) pet(s.body, 500 + (i % 2) * 15, s.now + i * 100)
    }
    rub()
    live(s, 3.5, () => undefined, false)
    rub()
    expect(s.body.emotion).toBe('love')
    expect(figure(s.body, s.now + 500, D, false).fx?.kind).toBe('hearts')
    expect(figure(s.body, s.now + 500, D, true).fx).toBeUndefined()

    grab(s.body, s.body.x, s.body.y - 20, s.now)
    for (let i = 0; i < 9; i++) drag(s.body, 500 + (i % 2) * 60, 380, (s.now += 80))
    expect(s.body.emotion).toBe('dizzy')
    release(s.body, (s.now += 200))
    let dizzy = false
    live(s, 4, (b) => (dizzy ||= b.state === 'perched' && b.emotion === 'dizzy'), false)
    expect(dizzy).toBe(true)
    expect(s.body.woozy).toBe(false)
  })

  test('jeu du chat : il fuit le curseur, se fatigue, se fait attraper ou gagne', () => {
    const s = sim(windows())
    const chase = (seconds: number): number => {
      let moves = 0
      let was = s.body.state
      for (let i = 0; i < seconds * 60; i++) {
        s.now += 1000 / 60
        // Le curseur lui colle au corps
        const pointer = { x: s.body.x + (i % 2) * 4, y: s.body.y - 20 }
        step(s.body, { now: s.now, dt: DT, world: s.world, pointer, diameter: D, reduced: false })
        if (was !== 'moving' && s.body.state === 'moving') moves++
        was = s.body.state
      }
      return moves
    }
    expect(tagged(s.body, s.now)).toBe(false)
    startTag(s.body, s.now)
    expect(chase(10)).toBeGreaterThan(3)
    expect(s.body.tag?.escapes).toBeGreaterThan(3)
    expect(tagged(s.body, s.now)).toBe(true)
    expect(s.body.emotion).toBe('cheer')
    startTag(s.body, s.now)
    chase(33)
    expect(s.body.tag).toBeNull()
  })
})
