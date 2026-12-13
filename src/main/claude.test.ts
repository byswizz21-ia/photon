import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, test, vi } from 'vitest'

const saved = [
  { id: 'a', title: 'Barre', updatedAt: 1, started: true, messages: [] },
  { id: 'b', title: 'Bulle', updatedAt: 2, started: true, messages: [], source: 'companion' },
  { id: 'c', title: 'Inconnue', updatedAt: 3, started: false, messages: [], source: 'autre' }
]

vi.mock('electron', () => ({ app: { getPath: () => 'C:\\photon', on: vi.fn() } }))
vi.mock('./notify', () => ({ notify: vi.fn() }))
vi.mock('./window', () => ({ send: vi.fn(), isVisible: () => true }))
// Faux claude.exe : présent, et un processus dont on garde les arguments et l'environnement.
interface FakeProc extends EventEmitter {
  stdin: PassThrough
  stdout: PassThrough
  stderr: PassThrough
  kill: () => void
}
const spawned: { args: string[]; env: NodeJS.ProcessEnv | undefined; proc: FakeProc }[] = []
vi.mock('node:child_process', () => ({
  spawn: (_exe: string, args: string[], options: { env?: NodeJS.ProcessEnv }) => {
    const proc = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: () => proc.emit('close', null)
    })
    spawned.push({ args, env: options.env, proc })
    return proc
  }
}))
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  existsSync: () => true
}))
const mcp = vi.hoisted(() => ({ config: null as string | null, agentOnly: [] as string[] }))
vi.mock('./mcp', () => ({
  MCP_SERVER: 'photon',
  mcpConfig: () => mcp.config,
  agentOnlyTools: () => mcp.agentOnly
}))
vi.mock('./store', () => ({
  readJson: (_file: string, parse: (raw: unknown) => unknown) => Promise.resolve(parse(saved)),
  writeJson: vi.fn()
}))

const {
  activity,
  answerApproval,
  ask,
  claudeArgs,
  claudeSnapshot,
  claudeState,
  companionCanUse,
  loadClaude,
  newConversation,
  onClaudeChange,
  openConversation,
  parseConversation,
  parseHistory,
  requestApproval,
  setMode,
  stopAnswer,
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

test('claudeArgs : outils de Photon (MCP) seulement si donnés', () => {
  const plain = claudeArgs({ mode: 'question', prompt: '', resume: false, id: 'x' })
  expect(plain).not.toContain('--mcp-config')
  expect(plain).not.toContain('--disallowedTools')
  const config = '{"mcpServers":{}}'
  const question = claudeArgs({
    mode: 'question',
    prompt: '',
    resume: false,
    id: 'x',
    mcp: { config, disallowed: ['mcp__photon__commande', 'mcp__photon__ouvrir'] }
  })
  expect(question[question.indexOf('--mcp-config') + 1]).toBe(config)
  expect(question).toContain('--strict-mcp-config')
  expect(question[question.indexOf('--allowedTools') + 1]).toBe('Read,Glob,Grep,mcp__photon__*')
  expect(question[question.indexOf('--disallowedTools') + 1]).toBe(
    'mcp__photon__commande,mcp__photon__ouvrir'
  )
  expect(question[question.indexOf('--tools') + 1]).toBe('Read,Glob,Grep')
  const agent = claudeArgs({
    mode: 'agent',
    prompt: '',
    resume: false,
    id: 'x',
    mcp: { config, disallowed: [] }
  })
  expect(agent).not.toContain('--disallowedTools')
  expect(agent[agent.indexOf('--allowedTools') + 1]).toContain('mcp__photon__*')
  // Chaque option à plusieurs valeurs est suivie d'une autre option.
  for (const flag of ['--mcp-config', '--allowedTools', '--disallowedTools']) {
    expect(question[question.indexOf(flag) + 2]?.startsWith('--')).toBe(true)
  }
})

test('systemPrompt : le compagnon ajoute sa consigne, la barre non', () => {
  const photon = systemPrompt('question', 'photon')
  const companion = systemPrompt('question', 'companion')
  expect(companion.startsWith(photon)).toBe(true)
  expect(companion).toContain('3 phrases au plus')
  expect(photon).not.toContain('compagnon')
  expect(companion).not.toContain('aller_vers')
  const tools = systemPrompt('question', 'companion', true)
  expect(tools.startsWith(companion)).toBe(true)
  expect(tools).toContain('aller_vers')
  expect(systemPrompt('question', 'photon', true)).toBe(photon)
})

test('activity : statuts des outils du compagnon', () => {
  expect(activity('mcp__photon__fenetres', {})).toBe('Je regarde tes fenêtres…')
  expect(activity('mcp__photon__aller_vers', {})).toBe('J’arrive…')
  expect(activity('mcp__photon__ouvrir', { cible: 'Spotify' })).toBe('J’ouvre Spotify…')
  expect(activity('mcp__photon__inconnu', {})).toBe('Réflexion…')
  expect(activity('Read', { file_path: 'C:\\a\\b.txt' })).toBe('Lecture de b.txt…')
})

test('hors réponse du compagnon : accord refusé, outils refusés', async () => {
  expect(await requestApproval({ title: 'T', detail: 'D' })).toBe(false)
  expect(companionCanUse({ agentOnly: false })).toBe(false)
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

test('ask du compagnon : MCP passé, accord par la bulle, refus à la fin', async () => {
  mcp.config = '{"mcpServers":{"photon":{}}}'
  mcp.agentOnly = ['mcp__photon__commande']
  setMode('question', 'companion')
  expect(ask('Bonjour', [], 'companion')).toBe(true)
  const question = spawned.at(-1)
  expect(question?.args).toContain('--mcp-config')
  expect(question?.args[question.args.indexOf('--disallowedTools') + 1]).toBe(
    'mcp__photon__commande'
  )
  expect(question?.env?.MCP_TOOL_TIMEOUT).toBe('600000')
  expect(companionCanUse({ agentOnly: false })).toBe(true)
  expect(companionCanUse({ agentOnly: true })).toBe(false)
  expect(await requestApproval({ title: 'T', detail: 'D' })).toBe(false) // Question : jamais
  question?.proc.emit('close', 0)

  setMode('agent', 'companion')
  expect(ask('Éteins', [], 'companion')).toBe(true)
  const agent = spawned.at(-1)
  expect(agent?.args).not.toContain('--disallowedTools')
  const accepted = requestApproval({ title: 'Mettre en veille', detail: 'veille' })
  const card = claudeSnapshot('companion').approval
  expect(card).toMatchObject({ title: 'Mettre en veille', detail: 'veille' })
  expect(claudeSnapshot('companion').current.messages.at(-1)?.status).toBe(
    'En attente de ton accord…'
  )
  expect(claudeState().approval).toBeNull() // la barre ne la montre pas
  answerApproval(card?.id, true)
  expect(await accepted).toBe(true)
  expect(claudeSnapshot('companion').approval).toBeNull()

  const dropped = requestApproval({ title: 'Ouvrir', detail: 'x.exe' })
  stopAnswer('companion') // réponse arrêtée : carte refusée
  expect(await dropped).toBe(false)
  expect(companionCanUse({ agentOnly: false })).toBe(false)

  setMode('bypass', 'companion')
  ask('Vas-y', [], 'companion')
  expect(await requestApproval({ title: 'T', detail: 'D' })).toBe(true) // Bypass : sans carte
  expect(claudeSnapshot('companion').approval).toBeNull()
  spawned.at(-1)?.proc.emit('close', 0)

  // Barre de Photon : jamais d'outils du compagnon.
  ask('Salut', [])
  const photon = spawned.at(-1)
  expect(photon?.args).not.toContain('--mcp-config')
  expect(photon?.env?.MCP_TOOL_TIMEOUT).toBeUndefined()
  expect(await requestApproval({ title: 'T', detail: 'D' })).toBe(false)
  photon?.proc.emit('close', 0)
  setMode('question', 'companion')
})
