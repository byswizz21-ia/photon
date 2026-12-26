import { beforeEach, describe, expect, it, vi } from 'vitest'

const world = vi.hoisted(() => ({
  idle: 5,
  open: false,
  pomodoro: { phase: 'idle', running: false },
  whisper: null as string | null,
  quiet: [] as (string | null)[],
  end: null as ((answered: boolean) => void) | null,
  hooks: {} as Record<string, (arg: unknown) => void>
}))
vi.mock('electron', () => ({ powerMonitor: { getSystemIdleTime: () => world.idle } }))
vi.mock('../claude', () => ({
  claudeSnapshot: () => ({ running: null }),
  localStamp: () => 'samedi 2026-12-26 15:00',
  whisper: vi.fn(() => Promise.resolve(world.whisper))
}))
vi.mock('../data', async () => ({
  data: { settings: (await import('../../shared/model')).defaultSettings() }
}))
vi.mock('../focus', () => ({ quietState: () => Promise.resolve(world.quiet.shift() ?? null) }))
vi.mock('../windows', () => ({ appName: () => Promise.resolve('FL Studio') }))
vi.mock('../window', () => ({ isVisible: () => false }))
vi.mock('./memory', () => ({ memoryPrompt: () => '' }))
vi.mock('./brain', () => ({
  bubbleOpen: () => world.open,
  remark: vi.fn((_text: string, end: (answered: boolean) => void) => (world.end = end))
}))
vi.mock('../pomodoro', () => ({ onPomodoro: vi.fn(), pomodoro: () => world.pomodoro }))
vi.mock('./reactions', () => ({ react: vi.fn() }))
vi.mock('./window', () => ({
  bodyShown: () => true,
  onActiveWindow: (run: (arg: unknown) => void) => (world.hooks.active = run),
  onBodyLayer: (_channel: string, run: (arg: unknown) => void) => (world.hooks.menu = run),
  setCompanionMood: vi.fn()
}))

const L = await import('./life')
const { remark } = await import('./brain')
const { react } = await import('./reactions')
const { data } = await import('../data')

const MIN = 60_000
const T0 = new Date(2026, 11, 26, 14, 0).getTime()
const never = (): number => 0.99
const always = (): number => 0

const ready = (): ReturnType<typeof L.newLife> => ({ ...L.newLife(T0), idle: 5 })

describe('pickMoment', () => {
  it('se tait après le lancement, avant l’écart, pendant « Pas maintenant »', () => {
    const life = ready()
    expect(L.pickMoment(life, 'often', T0 + 5 * MIN, always)).toBeNull()
    expect(L.pickMoment(life, 'often', T0 + 14 * MIN, always)).toBeNull()
    expect(L.pickMoment(life, 'often', T0 + 16 * MIN, always)?.kind).toBe('chat')
    expect(L.pickMoment(life, 'sometimes', T0 + 16 * MIN, always)).toBeNull()
    expect(L.pickMoment(life, 'never', T0 + 9999 * MIN, always)).toBeNull()
    life.hushUntil = T0 + 120 * MIN
    expect(L.pickMoment(life, 'often', T0 + 60 * MIN, always)).toBeNull()
  })

  it('ignoré : il espace ses phrases', () => {
    const life = { ...ready(), ignored: 2 }
    expect(L.pickMoment(life, 'often', T0 + 59 * MIN, always)).toBeNull()
    expect(L.pickMoment(life, 'often', T0 + 61 * MIN, always)).not.toBeNull()
  })

  it('attend une pause dans la frappe, quelqu’un devant le PC, et la fin des appels', () => {
    const at = T0 + 60 * MIN
    expect(L.pickMoment({ ...ready(), idle: 0 }, 'often', at, always)).toBeNull()
    expect(L.pickMoment({ ...ready(), idle: 300 }, 'often', at, always)).toBeNull()
    expect(L.pickMoment({ ...ready(), app: 'Microsoft Teams' }, 'often', at, always)).toBeNull()
    expect(L.pickMoment({ ...ready(), app: 'OBS Studio' }, 'often', at, always)).toBeNull()
    expect(L.pickMoment({ ...ready(), app: 'Obsidian' }, 'often', at, always)).not.toBeNull()
  })

  it('retour, longue session, app nouvelle, nuit', () => {
    const at = T0 + 60 * MIN
    const back = ready()
    L.seeIdle(back, 30 * 60, at - MIN)
    L.seeIdle(back, 3, at)
    expect(L.pickMoment(back, 'often', at, never)).toEqual({ kind: 'back', minutes: 30 })
    L.seeIdle(back, 3, at + 4 * MIN)
    expect(back.back).toBeNull()

    const long = ready()
    expect(L.pickMoment(long, 'often', T0 + 95 * MIN, never)?.kind).toBe('long')
    L.spoke(long, { kind: 'long', minutes: 95, app: '' }, 'x', T0 + 95 * MIN)
    expect(L.pickMoment(long, 'often', T0 + 120 * MIN, never)).toBeNull()

    const app = ready()
    expect(L.seeApp(app, 'FL Studio', at)).toBe(true)
    expect(L.pickMoment(app, 'often', at + MIN, never)).toBeNull()
    expect(L.pickMoment(app, 'often', at + 4 * MIN, never)).toEqual({
      kind: 'app',
      app: 'FL Studio'
    })
    L.seeApp(app, 'Chrome', at + 5 * MIN)
    expect(L.seeApp(app, 'FL Studio', at + 6 * MIN)).toBe(false)

    const night = new Date(2026, 11, 27, 0, 40).getTime()
    const late = { ...ready(), sessionAt: night }
    expect(L.pickMoment(late, 'often', night, never)?.kind).toBe('late')
    L.spoke(late, { kind: 'late', app: '' }, 'x', night)
    expect(L.pickMoment({ ...late, sessionAt: night }, 'often', night + 60 * MIN, never)).toBeNull()
  })
})

it('nightOf : même nuit avant et après minuit, rien en journée', () => {
  expect(L.nightOf(new Date(2026, 11, 26, 23, 40))).toBe(L.nightOf(new Date(2026, 11, 27, 4, 59)))
  expect(L.nightOf(new Date(2026, 11, 27, 5, 0))).toBe('')
})

it('cleanRemark : une phrase courte, sans guillemets', () => {
  expect(L.cleanRemark('\n« Tu bosses sur quoi ? »\nautre')).toBe('Tu bosses sur quoi ?')
  expect(L.cleanRemark('a'.repeat(200))).toBe('')
  expect(L.cleanRemark(null)).toBe('')
})

it('accessoire selon l’app, zapping', () => {
  expect(L.wearFor('Visual Studio Code', false)).toBe('glasses')
  expect(L.wearFor('FL Studio', false)).toBe('beret')
  expect(L.wearFor('Communityhub', false)).toBeNull()
  expect(L.wearFor('Google Chrome', true)).toBe('glasses')
  const zaps: number[] = []
  expect([...Array(7).keys()].map((i) => L.zapping(zaps, i * 1000))).toEqual([
    ...Array(6).fill(false),
    true
  ])
  expect(Array.from({ length: 20 }, (_, i) => L.zapping(zaps, i * 3000))).not.toContain(true)
})

describe('tick', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'setInterval').mockReturnValue({ unref: vi.fn() } as never)
    vi.mocked(remark).mockClear()
    world.idle = 5
    world.open = false
    world.whisper = '« Ça avance ? »'
    world.quiet = []
    L.startLife()
  })
  const later = (): number => Date.now() + 60 * MIN

  it('dit la phrase de Claude, ou une toute faite sans Claude', async () => {
    expect(await L.tick(later(), always)).toBe(true)
    expect(vi.mocked(remark).mock.calls[0]?.[0]).toBe('Ça avance ?')
    world.whisper = null
    L.startLife()
    expect(await L.tick(later(), always)).toBe(true)
    expect(vi.mocked(remark).mock.calls[1]?.[0]).not.toBe('')
  })

  it('se tait bulle ouverte, silencieux, ou si un jeu démarre pendant l’attente', async () => {
    world.open = true
    expect(await L.tick(later(), always)).toBe(false)
    world.open = false
    world.quiet = [null, 'fullscreen']
    expect(await L.tick(later(), always)).toBe(false)
    data.settings.companion.chatter = 'silent'
    expect(await L.tick(later(), always)).toBe(false)
    data.settings.companion.chatter = 'normal'
    expect(remark).not.toHaveBeenCalled()
  })

  it('« Pas maintenant » : 2 h de silence ; app nouvelle : curieux', async () => {
    world.hooks.menu?.('hush')
    expect(await L.tick(later(), always)).toBe(false)
    world.hooks.active?.('123')
    await vi.waitFor(() => expect(react).toHaveBeenCalledWith('curious'))
  })

  it('pomodoro en cours : il se tait', async () => {
    world.pomodoro = { phase: 'focus', running: true }
    expect(await L.tick(later(), always)).toBe(false)
    world.pomodoro = { phase: 'pause', running: true }
    expect(await L.tick(later(), always)).toBe(true)
  })
})
