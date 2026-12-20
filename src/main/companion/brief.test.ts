import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeSnapshot } from '../claude'

const world = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  open: false,
  running: null as ClaudeSnapshot['running'],
  mcp: '{}' as string | null,
  clock: new Date(2026, 11, 14, 8, 30)
}))

vi.mock('electron', () => ({ powerMonitor: { on: vi.fn() } }))
vi.mock('../claude', () => ({
  ask: vi.fn(() => true),
  claudeSnapshot: (): ClaudeSnapshot => ({
    available: true,
    running: world.running,
    mode: 'question',
    approval: null,
    current: { id: 'c1', title: '', updatedAt: 0, started: false, messages: [] }
  }),
  newConversation: vi.fn()
}))
vi.mock('../data', async () => ({
  data: { settings: (await import('../../shared/model')).defaultSettings() }
}))
vi.mock('../focus', () => ({ quietState: vi.fn(() => Promise.resolve(null)) }))
vi.mock('../mcp', () => ({ mcpConfig: () => world.mcp }))
vi.mock('../shared', () => ({
  sharedLoad: vi.fn((key: string) => Promise.resolve(world.store.get(key) ?? null)),
  sharedSave: vi.fn((key: string, value: unknown) => {
    world.store.set(key, value)
    return Promise.resolve()
  })
}))
vi.mock('../window', () => ({ isVisible: () => false }))
vi.mock('./brain', () => ({ bubbleOpen: () => world.open, openQuietly: vi.fn() }))
vi.mock('./window', () => ({ bodyShown: () => true }))

const { BRIEF_KEY, BRIEF_PROMPT, localDay, parseBriefDay, shouldBrief, startBrief, tryBrief } =
  await import('./brief')
const { ask, newConversation } = await import('../claude')
const { quietState } = await import('../focus')
const { sharedSave } = await import('../shared')
const { openQuietly } = await import('./brain')
const { powerMonitor } = await import('electron')

const at = (hours: number, minutes = 0): Date => new Date(2026, 11, 14, hours, minutes)
const clock = (): Date => world.clock

describe('localDay', () => {
  it('jour local sur 10 caractères', () => {
    expect(localDay(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05')
    expect(localDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('relit seulement un jour valide', () => {
    expect(parseBriefDay('2026-12-14')).toBe('2026-12-14')
    expect(parseBriefDay('14/12/2026')).toBeNull()
    expect(parseBriefDay(null)).toBeNull()
    expect(parseBriefDay(20261214)).toBeNull()
  })
})

describe('shouldBrief', () => {
  const ok = {
    settings: { enabled: true, chatter: 'normal', brief: true },
    body: true,
    now: at(8),
    lastDay: '2026-12-13',
    photonVisible: false,
    quiet: null,
    open: false,
    busy: false,
    available: true,
    tools: true
  } as const
  const not = (patch: Partial<Parameters<typeof shouldBrief>[0]>): boolean =>
    shouldBrief({ ...ok, ...patch })

  it('brief quand tout le permet, même jamais fait', () => {
    expect(shouldBrief(ok)).toBe(true)
    expect(not({ lastDay: null })).toBe(true)
  })

  it('réglages : brief actif, compagnon activé avec corps affiché, bavardage normal', () => {
    expect(not({ settings: { ...ok.settings, brief: false } })).toBe(false)
    expect(not({ settings: { ...ok.settings, enabled: false } })).toBe(false)
    expect(not({ settings: { ...ok.settings, chatter: 'silent' } })).toBe(false)
    expect(not({ body: false })).toBe(false)
  })

  it('le matin seulement, de 5 h à midi', () => {
    expect(not({ now: at(4, 59) })).toBe(false)
    expect(not({ now: at(5) })).toBe(true)
    expect(not({ now: at(11, 59) })).toBe(true)
    expect(not({ now: at(12) })).toBe(false)
    expect(not({ now: at(22) })).toBe(false)
  })

  it('une fois par jour', () => {
    expect(not({ lastDay: '2026-12-14' })).toBe(false)
  })

  it('Photon caché, ni plein écran ni Ne pas déranger, bulle fermée, Claude libre et présent', () => {
    expect(not({ photonVisible: true })).toBe(false)
    expect(not({ quiet: 'fullscreen' })).toBe(false)
    expect(not({ quiet: 'dnd' })).toBe(false)
    expect(not({ open: true })).toBe(false)
    expect(not({ busy: true })).toBe(false)
    expect(not({ available: false })).toBe(false)
    expect(not({ tools: false })).toBe(false)
  })
})

describe('tryBrief', () => {
  beforeEach(() => {
    world.store.clear()
    world.open = false
    world.running = null
    world.clock = at(8, 30)
    vi.mocked(ask).mockClear()
    vi.mocked(sharedSave).mockClear()
    vi.mocked(openQuietly).mockClear()
    vi.mocked(quietState).mockResolvedValue(null)
  })

  it('enregistre le jour, lance Claude puis ouvre la bulle, une seule fois', async () => {
    expect(await tryBrief(clock)).toBe(true)
    expect(world.store.get(BRIEF_KEY)).toBe('2026-12-14')
    expect(newConversation).toHaveBeenCalledWith('companion')
    expect(ask).toHaveBeenCalledWith('Brief du matin', [], 'companion', { prompt: BRIEF_PROMPT })
    // Jour enregistré avant de lancer : pas de double brief si Photon s'arrête pendant la réponse.
    const saved = vi.mocked(sharedSave).mock.invocationCallOrder[0] ?? Infinity
    expect(saved).toBeLessThan(vi.mocked(ask).mock.invocationCallOrder[0] ?? 0)
    expect(openQuietly).toHaveBeenCalledTimes(1)
    expect(await tryBrief(clock)).toBe(false)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('réveil et déverrouillage ensemble : un seul brief', async () => {
    const both = await Promise.all([tryBrief(clock), tryBrief(clock)])
    expect(both.filter(Boolean)).toHaveLength(1)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('Ne pas déranger, bulle ouverte, réponse en cours ou après-midi : rien, jour gardé libre', async () => {
    vi.mocked(quietState).mockResolvedValue('dnd')
    expect(await tryBrief(clock)).toBe(false)
    vi.mocked(quietState).mockResolvedValue(null)
    world.open = true
    expect(await tryBrief(clock)).toBe(false)
    world.open = false
    world.running = 'photon'
    expect(await tryBrief(clock)).toBe(false)
    world.running = null
    world.clock = at(14)
    expect(await tryBrief(clock)).toBe(false)
    expect(sharedSave).not.toHaveBeenCalled()
    expect(ask).not.toHaveBeenCalled()
  })

  it("état revu après l'attente de l'outil natif", async () => {
    vi.mocked(quietState).mockImplementation(() => {
      world.open = true // l'utilisateur ouvre la bulle pendant ce temps
      return Promise.resolve(null)
    })
    expect(await tryBrief(clock)).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('startBrief', () => {
  it('écoute le réveil et le déverrouillage, jamais Photon', () => {
    vi.useFakeTimers()
    startBrief()
    const events = vi.mocked(powerMonitor.on).mock.calls.map(([name]) => name)
    expect(events).toEqual(['resume', 'unlock-screen'])
    vi.useRealTimers()
  })
})
