import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CompanionScreen, CompanionWorld } from '../../shared/api'
import type { Bounds } from '../../shared/model'
import type { WinInfo, WindowList } from '../windows'

const { displays } = vi.hoisted(() => ({
  displays: [
    {
      id: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 }
    }
  ]
}))
vi.mock('electron', () => ({
  screen: { getAllDisplays: () => displays, getCursorScreenPoint: () => ({ x: 5, y: 6 }) }
}))
vi.mock('../windows', () => ({ listWindows: vi.fn() }))
const { listWindows } = await import('../windows')
const { busyScreens, platformsOf, startWorld, windowOf } = await import('./world')

// Écran 1 : 1920×1080, barre des tâches de 40 px. Écran 2 à sa droite : 1280×720, barre de 40 px.
const monitor1 = { x: 0, y: 0, width: 1920, height: 1080 }
const monitor2 = { x: 1920, y: 0, width: 1280, height: 720 }
const area1 = { x: 0, y: 0, width: 1920, height: 1040 }
const area2 = { x: 1920, y: 0, width: 1280, height: 680 }
const screens: CompanionScreen[] = [
  { id: 1, area: area1, busy: false },
  { id: 2, area: area2, busy: false }
]
const MIN = 80 // 2 diamètres de 40 px

const win = (handle: string, rect: Bounds, extra: Partial<WinInfo> = {}): WinInfo => {
  const second = rect.x >= monitor2.x
  return {
    handle,
    pid: 7,
    title: handle,
    className: 'App',
    rect,
    minimized: false,
    maximized: false,
    monitor: second ? monitor2 : monitor1,
    work: second ? area2 : area1,
    ...extra
  }
}
const list = (...windows: WinInfo[]): WindowList => ({ foreground: null, windows })
// Plateformes en [id, x1, x2, y, écran], sols compris.
const flat = (l: WindowList, s = screens): unknown[] =>
  platformsOf(l, s, MIN).map((p) => [p.id, p.x1, p.x2, p.y, p.screen])
const floors = [
  ['sol:1', 0, 1920, 1040, 1],
  ['sol:2', 1920, 3200, 680, 2]
]

test('bord du haut d’une fenêtre, puis le sol de chaque écran', () => {
  const platforms = platformsOf(
    list(win('10', { x: 100, y: 200, width: 600, height: 400 })),
    screens,
    MIN
  )
  expect(platforms[0]).toEqual({
    id: '10',
    win: '10',
    x1: 100,
    x2: 700,
    y: 200,
    left: 100,
    screen: 1
  })
  expect(platforms[1]).toEqual({
    id: 'sol:1',
    win: null,
    x1: 0,
    x2: 1920,
    y: 1040,
    left: 0,
    screen: 1
  })
  expect(platforms[2]).toMatchObject({ id: 'sol:2', win: null, left: 1920, screen: 2 })
})

test('fenêtre au-dessus qui coupe un bord en deux', () => {
  const top = win('1', { x: 400, y: 200, width: 200, height: 300 })
  const below = win('2', { x: 100, y: 300, width: 800, height: 400 })
  expect(flat(list(top, below))).toEqual([
    ['1', 400, 600, 200, 1],
    ['2', 100, 400, 300, 1],
    ['2:1', 600, 900, 300, 1],
    ...floors
  ])
  // les deux morceaux suivent la même fenêtre
  expect(platformsOf(list(top, below), screens, MIN)[2]).toMatchObject({ win: '2', left: 100 })
  expect(windowOf('2:1')).toBe('2')
  expect(windowOf('sol:1:1')).toBeNull()
})

test('fenêtre au-dessus qui couvre tout le bord ; fenêtre plus basse ne cache rien', () => {
  const cover = win('1', { x: 50, y: 250, width: 1000, height: 300 })
  const hidden = win('2', { x: 100, y: 300, width: 800, height: 400 })
  expect(flat(list(cover, hidden))).toEqual([['1', 50, 1050, 250, 1], ...floors])
  // ordre inverse : la fenêtre du bas ne cache pas celle du haut
  expect(flat(list(hidden, cover))).toEqual([
    ['2', 100, 900, 300, 1],
    ['1', 50, 1050, 250, 1],
    ...floors
  ])
})

test('segment trop court ignoré', () => {
  const top = win('1', { x: 160, y: 100, width: 800, height: 600 })
  const below = win('2', { x: 100, y: 300, width: 900, height: 300 }) // reste 60 px puis 40 px
  expect(flat(list(top, below))).toEqual([['1', 160, 960, 100, 1], ...floors])
  expect(flat(list(win('3', { x: 100, y: 300, width: 79, height: 300 })))).toEqual(floors)
  expect(flat(list(win('3', { x: 100, y: 300, width: 80, height: 300 }))).length).toBe(3)
})

test('fenêtre agrandie ignorée mais cache les fenêtres dessous, pas le sol', () => {
  const max = win('1', area1, { maximized: true })
  const below = win('2', { x: 100, y: 300, width: 800, height: 400 })
  expect(flat(list(max, below))).toEqual(floors)
  // repli GetWindowRect : l'agrandie déborde de quelques pixels sous la barre des tâches
  const wide = win('1', { x: -8, y: -8, width: 1936, height: 1056 }, { maximized: true })
  expect(flat(list(wide))).toEqual(floors)
})

test('fenêtre réduite ignorée et ne cache rien', () => {
  const min = win('1', { x: 0, y: 0, width: 1000, height: 1000 }, { minimized: true })
  const below = win('2', { x: 100, y: 300, width: 800, height: 400 })
  expect(flat(list(min, below))).toEqual([['2', 100, 900, 300, 1], ...floors])
})

test('sol de chaque écran, coupé par une fenêtre qui passe sous la barre des tâches', () => {
  expect(flat(list())).toEqual(floors)
  const low = win('1', { x: 300, y: 800, width: 400, height: 400 })
  expect(flat(list(low))).toEqual([
    ['1', 300, 700, 800, 1],
    ['sol:1', 0, 300, 1040, 1],
    ['sol:1:1', 700, 1920, 1040, 1],
    floors[1]
  ])
  // fenêtre ancrée en bas (moitié d'écran) : s'arrête pile sur le sol, qui reste entier
  const snapped = win('2', { x: 0, y: 520, width: 960, height: 520 })
  expect(flat(list(snapped))).toEqual([['2', 0, 960, 520, 1], ...floors])
})

test('bord collé en haut de l’écran ou hors de la zone de travail : ignoré', () => {
  expect(flat(list(win('1', { x: 0, y: 0, width: 960, height: 1040 })))).toEqual(floors)
  expect(flat(list(win('1', { x: 100, y: 39, width: 500, height: 300 })))).toEqual(floors)
  expect(flat(list(win('1', { x: 100, y: 40, width: 500, height: 300 }))).length).toBe(3)
  expect(flat(list(win('1', { x: 100, y: 1100, width: 500, height: 300 })))).toEqual(floors)
})

test('écran en plein écran : busy, sans plateformes ni sol', () => {
  const game = win('9', monitor2)
  const shown = win('1', { x: 100, y: 300, width: 600, height: 300 })
  const bounds = [
    { id: 1, bounds: monitor1 },
    { id: 2, bounds: monitor2 }
  ]
  const busy = busyScreens(list(game, shown), bounds)
  expect([...busy]).toEqual([2])
  const marked = screens.map((s) => ({ ...s, busy: busy.has(s.id) }))
  expect(flat(list(game, shown), marked)).toEqual([['1', 100, 700, 300, 1], floors[0]])
  // tout occupé : plus rien
  expect(
    flat(
      list(),
      marked.map((s) => ({ ...s, busy: true }))
    )
  ).toEqual([])
})

test('plein écran : arrondis tolérés ; agrandie ou réduite ne comptent pas', () => {
  const bounds = [{ id: 1, bounds: monitor1 }]
  const rounded = win('1', { x: 1, y: 0, width: 1919, height: 1081 })
  expect([...busyScreens(list(rounded), bounds)]).toEqual([1])
  expect(busyScreens(list(win('1', monitor1, { maximized: true })), bounds).size).toBe(0)
  expect(busyScreens(list(win('1', monitor1, { minimized: true })), bounds).size).toBe(0)
  expect(busyScreens(list(win('1', { x: 0, y: 0, width: 1920, height: 1040 })), bounds).size).toBe(
    0
  )
})

test('coordonnées sur 2 écrans : fenêtre à cheval coupée en deux segments', () => {
  const right = win('5', { x: 2000, y: 100, width: 500, height: 300 })
  const across = win('6', { x: 1600, y: 300, width: 800, height: 300 })
  expect(flat(list(right, across))).toEqual([
    ['5', 2000, 2500, 100, 2],
    ['6', 1600, 1920, 300, 1],
    ['6:1', 1920, 2000, 300, 2],
    ...floors
  ])
  // bord sous la zone de travail de l'écran 2 (plus petit) : seul le morceau de l'écran 1 reste
  const low = win('7', { x: 1700, y: 700, width: 600, height: 200 })
  expect(flat(list(low))).toEqual([['7', 1700, 1920, 700, 1], ...floors])
})

// Boucle de lecture

const listMock = vi.mocked(listWindows)
const body = (state: 'perched' | 'asleep' | 'hidden', perch: string | null = null) => ({
  state,
  perch,
  x: 0,
  y: 0
})
const reads = (): number => listMock.mock.calls.length
const run = (sent: CompanionWorld[] = []): ReturnType<typeof startWorld> =>
  startWorld(
    (w) => void sent.push(w),
    () => 40
  )
const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  listMock.mockReset()
})
afterEach(() => vi.useRealTimers())

test('lit tout de suite puis toutes les 250 ms, envoie le monde à chaque lecture', async () => {
  listMock.mockResolvedValue({
    foreground: '10',
    windows: [win('10', { x: 100, y: 200, width: 600, height: 400 })]
  })
  const sent: CompanionWorld[] = []
  const loop = run(sent)
  await tick(0)
  expect(reads()).toBe(1)
  expect(sent[0]).toMatchObject({ active: '10', cursor: { x: 5, y: 6 } })
  expect(sent[0]?.screens).toEqual([{ id: 1, area: displays[0]?.workArea, busy: false }])
  expect(sent[0]?.platforms.map((p) => p.id)).toEqual(['10', 'sol:1'])
  await tick(1000)
  expect(reads()).toBe(5)
  expect(sent.length).toBe(5)
  loop.stop()
  await tick(1000)
  expect(reads()).toBe(5)
})

test('jamais deux lectures en parallèle ; refresh pendant une lecture relit juste après', async () => {
  let finish: (l: WindowList | null) => void = () => {}
  listMock.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
  const loop = run()
  await tick(0)
  loop.refresh()
  loop.refresh()
  await tick(2000)
  expect(reads()).toBe(1)
  finish(list())
  await tick(0)
  expect(reads()).toBe(2)
  loop.stop()
})

test('premier monde : attend la 1re lecture réussie', async () => {
  listMock.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
  listMock.mockResolvedValue({
    foreground: '10',
    windows: [win('10', { x: 100, y: 200, width: 600, height: 400 })]
  })
  const sent: CompanionWorld[] = []
  const loop = run(sent)
  await tick(250) // outil en compilation : rien d'envoyé
  expect(reads()).toBe(2)
  expect(sent).toEqual([])
  await tick(250)
  expect(sent.length).toBe(1)
  expect(sent[0]?.active).toBe('10')
  expect(sent[0]?.platforms[0]?.id).toBe('10')
  loop.stop()
})

test('premier monde : envoyé quand même après 3 s si l’outil ne répond pas', async () => {
  listMock.mockResolvedValue(null)
  const sent: CompanionWorld[] = []
  const loop = run(sent)
  await tick(2999)
  expect(sent).toEqual([])
  await tick(1)
  expect(sent.length).toBe(1)
  expect(sent[0]?.platforms.map((p) => p.id)).toEqual(['sol:1'])
  loop.stop()
})

test('outil en panne : un essai toutes les 30 s, refresh force une lecture', async () => {
  listMock.mockResolvedValue(null)
  const loop = run()
  await tick(10_000) // échecs toutes les 250 ms pendant 10 s
  expect(reads()).toBe(41)
  await tick(29_999)
  expect(reads()).toBe(41)
  await tick(1)
  expect(reads()).toBe(42)
  // l'outil revient : refresh relit tout de suite, puis rythme normal
  listMock.mockResolvedValue(list())
  loop.refresh()
  await tick(0)
  expect(reads()).toBe(43)
  await tick(250)
  expect(reads()).toBe(44)
  loop.stop()
})

test('endormi ou caché : une lecture par seconde ; refresh et réveil lisent tout de suite', async () => {
  listMock.mockResolvedValue(list())
  const sent: CompanionWorld[] = []
  const loop = run(sent)
  await tick(0)
  loop.setBody(body('asleep'))
  await tick(250) // lecture déjà programmée
  const asleep = reads()
  await tick(3000)
  expect(reads() - asleep).toBe(3)
  expect(sent.length).toBe(reads()) // un monde par lecture : le curseur sert au réveil
  loop.refresh() // écrans changés : vraie lecture même endormi
  await tick(0)
  expect(reads() - asleep).toBe(4)
  loop.setBody(body('hidden'))
  await tick(1000)
  expect(reads() - asleep).toBe(5)
  loop.setBody(body('perched')) // réveil
  await tick(0)
  expect(reads() - asleep).toBe(6)
  await tick(250)
  expect(reads() - asleep).toBe(7)
  loop.stop()
})

test('fenêtre portée qui bouge : 33 ms pendant 400 ms, puis 250 ms', async () => {
  let x = 100
  listMock.mockImplementation(async () => list(win('10', { x, y: 200, width: 600, height: 400 })))
  const loop = run()
  loop.setBody(body('perched', '10'))
  await tick(0)
  await tick(250)
  const before = reads()
  x = 150 // la fenêtre bouge
  await tick(250) // lecture qui voit le mouvement
  const moved = reads()
  expect(moved - before).toBe(1)
  await tick(330)
  expect(reads() - moved).toBe(10)
  await tick(1000) // immobile : retour à 250 ms
  const rest = reads()
  await tick(1000)
  expect(reads() - rest).toBe(4)
  loop.stop()
})
