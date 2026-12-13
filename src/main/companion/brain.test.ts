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
  stopAnswer: vi.fn()
}))
vi.mock('../data', () => ({ data: { settings: {} } }))
vi.mock('../focus', () => ({ quietState: vi.fn() }))
vi.mock('../shortcut', () => ({
  registerShortcut: shortcuts.register,
  unregisterShortcut: shortcuts.unregister
}))
vi.mock('../window', () => ({ send: vi.fn(), showWindow: vi.fn() }))
vi.mock('./window', () => ({
  focusBodyLayer: vi.fn(),
  hasKeyboard: vi.fn(),
  onBodyLayer: vi.fn(),
  releaseFocus: vi.fn(),
  sendBodyLayer: vi.fn(),
  showBubble: vi.fn()
}))

const { applyBrain, bubbleState, parseMode, parseText, wantsToSpeak } = await import('./brain')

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
})

describe('wantsToSpeak', () => {
  const idle = { busy: false, approval: null }
  const busy = { busy: true, approval: null }
  const asking = { busy: true, approval: 'r1' }

  it('parle quand une réponse finit bulle fermée', () => {
    expect(wantsToSpeak(busy, idle, false)).toBe(true)
    expect(wantsToSpeak(busy, idle, true)).toBe(false)
    expect(wantsToSpeak(idle, busy, false)).toBe(false)
  })

  it('parle une fois par action qui attend son accord', () => {
    expect(wantsToSpeak(busy, asking, false)).toBe(true)
    expect(wantsToSpeak(asking, asking, false)).toBe(false)
    expect(wantsToSpeak(asking, { busy: true, approval: 'r2' }, false)).toBe(true)
    expect(wantsToSpeak(busy, asking, true)).toBe(false)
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
