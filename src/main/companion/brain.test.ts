import { describe, expect, it, vi } from 'vitest'
import type { ClaudeMessage, ClaudeSource } from '../../shared/api'
import { defaultSettings, type Settings } from '../../shared/model'
import type { ClaudeSnapshot } from '../claude'

const claude = vi.hoisted(() => ({ setMode: vi.fn() }))
const shortcuts = vi.hoisted(() => ({ register: vi.fn(), unregister: vi.fn() }))

vi.mock('../claude', () => ({
  answerApproval: vi.fn(),
  ask: vi.fn(),
  claudeSnapshot: (): ClaudeSnapshot => snap(null),
  newConversation: vi.fn(),
  onClaudeChange: vi.fn(),
  openConversation: vi.fn(),
  setMode: claude.setMode,
  stopAnswer: vi.fn(),
  warmClaude: vi.fn()
}))
vi.mock('./guide', () => ({
  askShown: vi.fn(),
  currentGuide: () => null,
  endGuide: vi.fn(),
  nextStep: vi.fn(),
  startGuide: vi.fn()
}))
vi.mock('../data', async () => ({
  data: { settings: (await import('../../shared/model')).defaultSettings() }
}))
vi.mock('../focus', () => ({ quietState: vi.fn() }))
vi.mock('../notify', () => ({ setAnnouncer: vi.fn() }))
vi.mock('../shortcut', () => ({
  registerShortcut: shortcuts.register,
  unregisterShortcut: shortcuts.unregister
}))
vi.mock('../window', () => ({ isVisible: vi.fn(), send: vi.fn(), showWindow: vi.fn() }))
vi.mock('./window', () => ({
  bodyShown: vi.fn(),
  focusBodyLayer: vi.fn(),
  hasKeyboard: vi.fn(),
  onBodyLayer: vi.fn(),
  onClickAway: vi.fn(),
  releaseFocus: vi.fn(),
  sendBodyLayer: vi.fn(),
  showBubble: vi.fn()
}))

const {
  announce,
  applyBrain,
  bubbleOpen,
  bubbleState,
  openQuietly,
  parseMode,
  parseText,
  shouldAnnounce,
  startBrain,
  wantsToSpeak
} = await import('./brain')
const { data } = await import('../data')
const { quietState } = await import('../focus')
const { isVisible } = await import('../window')
const layer = await import('./window')

const say = (role: ClaudeMessage['role'], text: string): ClaudeMessage => ({ role, text })

function snap(running: ClaudeSource | null, extra: Partial<ClaudeSnapshot> = {}): ClaudeSnapshot {
  return {
    available: true,
    running,
    mode: 'question',
    approval: null,
    current: { id: 'c1', title: '', updatedAt: 0, started: false, messages: [] },
    ...extra
  }
}

describe('bubbleState', () => {
  it('garde les 4 derniers messages de sa conversation', () => {
    const messages = ['a', 'b', 'c', 'd', 'e'].map((t) => say('user', t))
    const current = { id: 'c2', title: 'a', updatedAt: 1, started: true, messages }
    const bubble = bubbleState(true, snap(null, { current }))
    expect(bubble.messages.map((m) => m.text)).toEqual(['b', 'c', 'd', 'e'])
    expect(bubble).toMatchObject({ open: true, conversation: 'c2', busy: false, elsewhere: false })
  })

  it('distingue sa réponse de celle de Photon', () => {
    expect(bubbleState(false, snap('companion'))).toMatchObject({ busy: true, elsewhere: false })
    expect(bubbleState(false, snap('photon'))).toMatchObject({ busy: false, elsewhere: true })
  })

  it('montre le mode de la session, jamais une validation de Photon', () => {
    expect(bubbleState(false, snap(null, { mode: 'bypass' })).mode).toBe('bypass')
    expect(bubbleState(false, snap(null, { mode: 'agent' })).mode).toBe('agent')
    const approval = { id: 'r1', title: 'Exécuter une commande', detail: 'dir' }
    expect(bubbleState(false, snap('photon', { approval })).approval).toBeNull()
    expect(bubbleState(false, snap('companion', { approval })).approval).toEqual(approval)
  })

  it("porte l'annonce seulement bulle ouverte", () => {
    const note = { title: 'Pomodoro', body: 'Pause !' }
    expect(bubbleState(true, snap(null), note).announce).toEqual(note)
    expect(bubbleState(false, snap(null), note).announce).toBeNull()
    expect(bubbleState(true, snap(null)).announce).toBeNull()
  })
})

describe('wantsToSpeak', () => {
  const idle = { busy: false, approval: null }
  const busy = { busy: true, approval: null }
  const asking = { busy: true, approval: 'r1' }

  it('parle quand une réponse finit bulle fermée', () => {
    expect(wantsToSpeak(busy, idle, false, 'normal')).toBe(true)
    expect(wantsToSpeak(busy, idle, true, 'normal')).toBe(false)
    expect(wantsToSpeak(idle, busy, false, 'normal')).toBe(false)
  })

  it('parle une fois par action qui attend son accord', () => {
    expect(wantsToSpeak(busy, asking, false, 'normal')).toBe(true)
    expect(wantsToSpeak(asking, asking, false, 'normal')).toBe(false)
    expect(wantsToSpeak(asking, { busy: true, approval: 'r2' }, false, 'normal')).toBe(true)
    expect(wantsToSpeak(busy, asking, true, 'normal')).toBe(false)
  })

  it('silencieux : rien en fin de réponse, toujours pour un accord', () => {
    expect(wantsToSpeak(busy, idle, false, 'silent')).toBe(false)
    expect(wantsToSpeak(busy, asking, false, 'silent')).toBe(true)
    expect(wantsToSpeak(busy, asking, true, 'silent')).toBe(false)
  })
})

describe('shouldAnnounce', () => {
  const ok = {
    settings: { enabled: true, chatter: 'normal', announce: true },
    source: 'pomodoro',
    actions: false,
    body: true,
    talking: false,
    approval: false,
    photonVisible: false,
    quiet: null
  } as const
  const not = (patch: Partial<Parameters<typeof shouldAnnounce>[0]>): boolean =>
    shouldAnnounce({ ...ok, ...patch })

  it('annonce quand tout le permet', () => {
    expect(shouldAnnounce(ok)).toBe(true)
    expect(not({ source: 'calendar' })).toBe(true)
  })

  it('réglages : Annoncer actif, Bavardage normal, compagnon activé', () => {
    expect(not({ settings: { ...ok.settings, announce: false } })).toBe(false)
    expect(not({ settings: { ...ok.settings, chatter: 'silent' } })).toBe(false)
    expect(not({ settings: { ...ok.settings, enabled: false } })).toBe(false)
  })

  it('ni musique, ni arrêt du PC, ni test, ni notification à boutons', () => {
    expect(not({ source: 'music' })).toBe(false)
    expect(not({ source: 'always' })).toBe(false)
    expect(not({ source: 'test' })).toBe(false)
    expect(not({ actions: true })).toBe(false)
  })

  it('corps affiché, conversation pas coupée, Photon caché, ni plein écran ni Ne pas déranger', () => {
    expect(not({ body: false })).toBe(false)
    expect(not({ talking: true })).toBe(false)
    expect(not({ approval: true })).toBe(false)
    expect(not({ photonVisible: true })).toBe(false)
    expect(not({ quiet: 'fullscreen' })).toBe(false)
    expect(not({ quiet: 'dnd' })).toBe(false)
  })
})

describe('arguments du calque', () => {
  it('texte non vide de 8000 caractères au plus', () => {
    expect(parseText('Bonjour')).toBe('Bonjour')
    expect(parseText('   ')).toBeNull()
    expect(parseText(42)).toBeNull()
    expect(parseText('a'.repeat(8000))).not.toBeNull()
    expect(parseText('a'.repeat(8001))).toBeNull()
  })

  it("les trois modes, rien d'autre", () => {
    expect(parseMode('agent')).toBe('agent')
    expect(parseMode('question')).toBe('question')
    expect(parseMode('bypass')).toBe('bypass')
    expect(parseMode('root')).toBeNull()
  })
})

describe('applyBrain', () => {
  const settings = (companion: Partial<Settings['companion']>): Settings => {
    const base = defaultSettings()
    return { ...base, companion: { ...base.companion, ...companion } }
  }

  it('enregistre le raccourci, le rend quand aucun ou désactivé', () => {
    applyBrain(settings({}))
    expect(shortcuts.register).toHaveBeenLastCalledWith(
      'companion',
      'Super+Alt+C',
      [],
      expect.any(Function)
    )
    applyBrain(settings({ shortcut: '' }))
    expect(shortcuts.unregister).toHaveBeenCalledTimes(1)
    applyBrain(settings({ shortcut: 'Ctrl+Alt+C' }))
    expect(shortcuts.register).toHaveBeenLastCalledWith(
      'companion',
      'Ctrl+Alt+C',
      [],
      expect.any(Function)
    )
    applyBrain(settings({ shortcut: 'Ctrl+Alt+C', enabled: false }))
    expect(shortcuts.unregister).toHaveBeenCalledTimes(2)
    expect(shortcuts.register).toHaveBeenCalledTimes(2) // inchangé : pas réenregistré
  })

  it('applique le mode du réglage seulement quand il change', () => {
    claude.setMode.mockClear()
    applyBrain(settings({ mode: 'agent' }))
    applyBrain(settings({ mode: 'agent', size: 'large' }))
    expect(claude.setMode).toHaveBeenCalledTimes(1)
    expect(claude.setMode).toHaveBeenCalledWith('agent', 'companion')
  })
})

describe('announce', () => {
  const last = (): unknown => vi.mocked(layer.showBubble).mock.lastCall?.[0]

  it('ouvre la bulle sur la notification, une nouvelle remplace la précédente', async () => {
    data.settings = {
      ...defaultSettings(),
      companion: { ...defaultSettings().companion, announce: true }
    }
    vi.mocked(layer.bodyShown).mockReturnValue(true)
    vi.mocked(isVisible).mockReturnValue(false)
    vi.mocked(quietState).mockResolvedValue(null)
    startBrain()
    const click = vi.fn()
    expect(await announce('pomodoro', { title: 'Pause', body: '5 min' }, vi.fn())).toBe(true)
    expect(last()).toMatchObject({ open: true, announce: { title: 'Pause', body: '5 min' } })
    expect(await announce('calendar', { title: 'Réunion' }, click)).toBe(true)
    expect(last()).toMatchObject({ open: true, announce: { title: 'Réunion', body: '' } })

    // Clic sur la carte : son action, puis la bulle se ferme et oublie l'annonce.
    const channel = vi
      .mocked(layer.onBodyLayer)
      .mock.calls.find(([name]) => name === 'companion:announce-click')
    channel?.[1]()
    expect(click).toHaveBeenCalledTimes(1)
    expect(last()).toMatchObject({ open: false, announce: null })
  })

  it('se tait en Ne pas déranger ou Photon ouvert', async () => {
    vi.mocked(layer.bodyShown).mockReturnValue(true)
    vi.mocked(layer.showBubble).mockClear()
    vi.mocked(isVisible).mockReturnValue(false)
    vi.mocked(quietState).mockResolvedValue('dnd')
    expect(await announce('pomodoro', { title: 'Pause' }, vi.fn())).toBe(false)
    vi.mocked(quietState).mockResolvedValue(null)
    vi.mocked(isVisible).mockReturnValue(true)
    expect(await announce('pomodoro', { title: 'Pause' }, vi.fn())).toBe(false)
    expect(layer.showBubble).not.toHaveBeenCalled()
  })
})

describe('openQuietly', () => {
  it('ouvre la bulle sans prendre le clavier (brief du matin)', () => {
    vi.mocked(layer.focusBodyLayer).mockClear()
    expect(bubbleOpen()).toBe(false)
    openQuietly()
    expect(bubbleOpen()).toBe(true)
    expect(vi.mocked(layer.showBubble).mock.lastCall?.[0]).toMatchObject({ open: true })
    expect(layer.focusBodyLayer).not.toHaveBeenCalled()
  })
})
