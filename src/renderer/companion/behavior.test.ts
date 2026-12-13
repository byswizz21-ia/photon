import { describe, expect, test } from 'vitest'
import type { CompanionScreen, CompanionWorld, Platform } from '../../shared/api'
import {
  choosePlatform,
  createBody,
  drag,
  figure,
  frameRate,
  grab,
  hitTest,
  hide,
  listen,
  nearestPlatform,
  sleep,
  release,
  snapshot,
  step,
  summon,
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

  test('respire et cligne au repos à 30 images/s', () => {
    const s = sim(world([win('A', 300, 300, 400)], { active: 'A' }))
    s.pointer = { x: 10, y: 10 }
    run(s, 1)
    expect(frameRate(s.body, s.now)).toBe(30)
    let minEye = 1
    let minSy = 2
    let maxSy = 0
    for (let i = 0; i < 600; i++) {
      run(s, DT)
      const p = figure(s.body, s.now, D, false).pose
      minEye = Math.min(minEye, p.eyeOpen)
      minSy = Math.min(minSy, p.sy)
      maxSy = Math.max(maxSy, p.sy)
    }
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
