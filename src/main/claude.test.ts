import { expect, test, vi } from 'vitest'

const saved = [
  { id: 'a', title: 'Barre', updatedAt: 1, started: true, messages: [] },
  { id: 'b', title: 'Bulle', updatedAt: 2, started: true, messages: [], source: 'companion' },
  { id: 'c', title: 'Inconnue', updatedAt: 3, started: false, messages: [], source: 'autre' }
]

vi.mock('electron', () => ({ app: { getPath: () => 'C:\\photon', on: vi.fn() } }))
vi.mock('./notify', () => ({ notify: vi.fn() }))
vi.mock('./window', () => ({ send: vi.fn(), isVisible: () => true }))
vi.mock('./store', () => ({
  readJson: (_file: string, parse: (raw: unknown) => unknown) => Promise.resolve(parse(saved)),
  writeJson: vi.fn()
}))

const {
  claudeArgs,
  claudeSnapshot,
  claudeState,
  loadClaude,
  newConversation,
  onClaudeChange,
  openConversation,
  parseConversation,
  parseHistory,
  setMode,
  systemPrompt
} = await import('./claude')

test('parseConversation : source gardée si valide, ignorée sinon', () => {
  const [photon, companion, unknown] = parseHistory(saved)
  expect(photon?.source).toBeUndefined() // absente = barre de Photon
  expect(companion?.source).toBe('companion')
  expect(unknown).toBeDefined()
  expect(unknown && 'source' in unknown).toBe(false)
  expect(parseConversation({ id: 'x', messages: [], source: 'photon' })?.source).toBe('photon')
  expect(parseConversation({ id: 'x' })).toBeNull()
})

test('claudeArgs : mode Question en lecture seule, sans bypass', () => {
  const args = claudeArgs({ mode: 'question', prompt: 'P', resume: false, id: 'id1' })
  expect(args[args.indexOf('--tools') + 1]).toBe('Read,Glob,Grep')
  expect(args).not.toContain('bypassPermissions')
  expect(args).toContain('--permission-prompt-tool')
  expect(args[args.indexOf('--append-system-prompt') + 1]).toBe('P')
  expect(args.slice(-2)).toEqual(['--session-id', 'id1'])
})

test('claudeArgs : Agent a les outils d’action, Bypass ne demande rien, reprise par --resume', () => {
  const agent = claudeArgs({ mode: 'agent', prompt: '', resume: true, id: 'id2' })
  expect(agent[agent.indexOf('--tools') + 1]).toContain('PowerShell')
  expect(agent).not.toContain('bypassPermissions')
  expect(agent.slice(-2)).toEqual(['--resume', 'id2'])
  const bypass = claudeArgs({ mode: 'bypass', prompt: '', resume: false, id: 'id3' })
  expect(bypass).toContain('bypassPermissions')
  expect(bypass).not.toContain('--permission-prompt-tool')
})

test('systemPrompt : le compagnon ajoute sa consigne, la barre non', () => {
  const photon = systemPrompt('question', 'photon')
  const companion = systemPrompt('question', 'companion')
  expect(companion.startsWith(photon)).toBe(true)
  expect(companion).toContain('3 phrases au plus')
  expect(photon).not.toContain('compagnon')
})

test('setMode : un mode par source, valeur inconnue refusée', () => {
  setMode('nimporte', 'companion')
  expect(claudeSnapshot('companion').mode).toBe('question')
  setMode('bypass', 'companion')
  expect(claudeSnapshot('companion').mode).toBe('bypass')
  setMode('agent', 'companion')
  expect(claudeSnapshot('companion').mode).toBe('agent')
  expect(claudeState().mode).toBe('question') // la barre garde son mode
  setMode('bypass')
  expect(claudeState().mode).toBe('bypass')
  setMode('question')
})

test('conversations : une courante par source, source posée à la création', () => {
  newConversation('companion')
  const companion = claudeSnapshot('companion').current
  expect(companion.source).toBe('companion')
  expect(claudeState().current.id).not.toBe(companion.id)
  expect(claudeState().current.source).toBe('photon')
  expect(claudeSnapshot('companion').running).toBeNull()
  expect(claudeSnapshot('companion').approval).toBeNull()
})

test('openConversation : reprise dans la barre ou la bulle, écouteurs prévenus', async () => {
  await loadClaude()
  const listener = vi.fn()
  const off = onClaudeChange(listener)
  openConversation('b', 'photon') // « Ouvrir dans Photon » depuis le compagnon
  expect(claudeState().current.id).toBe('b')
  openConversation('a', 'companion')
  expect(claudeSnapshot('companion').current.id).toBe('a')
  openConversation('inconnue', 'companion')
  expect(claudeSnapshot('companion').current.id).toBe('a')
  expect(listener).toHaveBeenCalledTimes(2)
  off()
  newConversation()
  expect(listener).toHaveBeenCalledTimes(2)
})
