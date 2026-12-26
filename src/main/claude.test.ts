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
  localStamp,
  withClock,
  newConversation,
  onClaudeChange,
  openConversation,
  parseConversation,
  parseHistory,
  requestApproval,
  setMode,
  stopAnswer,
  systemPrompt,
  warmClaude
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
  expect(args[args.indexOf('--tools') + 1]).toBe('Read,Glob,Grep,WebSearch')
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
  expect(question[question.indexOf('--allowedTools') + 1]).toBe(
    'Read,Glob,Grep,WebSearch,mcp__photon__*'
  )
  expect(question[question.indexOf('--disallowedTools') + 1]).toBe(
    'mcp__photon__commande,mcp__photon__ouvrir'
  )
  expect(question[question.indexOf('--tools') + 1]).toBe('Read,Glob,Grep,WebSearch')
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
  expect(companion).toContain('2 phrases courtes au plus')
  expect(companion).toContain('```visuel')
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

test('activity : statuts des outils V4', () => {
  const status = (name: string, input: Record<string, unknown> = {}): string =>
    activity(`mcp__photon__${name}`, input)
  expect(status('capture')).toBe('Je regarde ton écran…')
  expect(status('presse_papier', { action: 'lire' })).toBe('Je lis ton presse-papier…')
  expect(status('presse_papier', { action: 'ecrire' })).toBe('Je le mets dans ton presse-papier…')
  expect(status('taches', { action: 'ajouter' })).toBe('Je note…')
  expect(status('taches', { action: 'lister' })).toBe('Je regarde ta to-do…')
  expect(status('note')).toBe('Je note…')
  expect(status('rappels', { action: 'annuler' })).toBe('J’annule le rappel…')
  expect(status('agenda')).toBe('Je regarde l’agenda…')
  expect(status('meteo')).toBe('Je regarde la météo…')
  expect(status('processus')).toBe('Je regarde tes processus…')
  for (const name of ['systeme', 'temperatures', 'ports', 'fermer_processus', 'fermer_port']) {
    expect(status(name)).not.toBe('Réflexion…')
  }
  for (const name of ['rappel', 'depots']) expect(status(name)).not.toBe('Réflexion…')
})

test('systemPrompt : consignes des outils V4 et heure locale', () => {
  const now = new Date(2026, 11, 13, 8, 5)
  expect(localStamp(now)).toBe('dimanche 2026-12-13 08:05')
  const tools = systemPrompt('agent', 'companion', true)
  for (const word of ['capture', 'presse_papier', 'rappel', 'taches', 'processus', 'ports']) {
    expect(tools).toContain(word)
  }
  expect(tools).not.toContain('Maintenant') // consignes fixes : cache de Claude Code gardé
  expect(withClock('Brief', now)).toBe('(Maintenant : dimanche 2026-12-13 08:05.)\nBrief')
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

test('ask : prompt envoyé à Claude, texte affiché dans la conversation', () => {
  expect(ask('Brief du matin', [], 'companion', { prompt: 'Météo, agenda' })).toBe(true)
  const run = spawned.at(-1)
  const sent = JSON.parse(String(run?.proc.stdin.read())) as { message: { content: string } }
  // Outils de Photon présents : l'heure locale part en tête de la question.
  expect(sent.message.content).toMatch(/^\(Maintenant : .+\.\)\nMétéo, agenda$/)
  const messages = claudeSnapshot('companion').current.messages
  expect(messages.at(-2)).toEqual({ role: 'user', text: 'Brief du matin' })
  run?.proc.emit('close', 0)
  // Sans option : le texte part tel quel.
  expect(ask('Salut', [], 'companion')).toBe(true)
  const plain = spawned.at(-1)
  const plainSent = JSON.parse(String(plain?.proc.stdin.read())) as { message: { content: string } }
  expect(plainSent.message.content).toMatch(/\nSalut$/)
  plain?.proc.emit('close', 0)
})

// Une ligne du processus, lue par Photon avant de continuer.
const says = async (proc: FakeProc | undefined, event: unknown): Promise<void> => {
  proc?.stdout.write(`${JSON.stringify(event)}\n`)
  await new Promise((resolve) => setTimeout(resolve, 5))
}

test('processus gardé ouvert : prélancé, réutilisé, remplacé si le mode change', async () => {
  newConversation('companion')
  setMode('question', 'companion')
  const before = spawned.length
  warmClaude('companion')
  warmClaude('companion')
  expect(spawned.length).toBe(before + 1) // une seule fois, sans question en cours
  expect(claudeSnapshot('companion').running).toBeNull()
  const proc = spawned.at(-1)?.proc

  for (const text of ['Un', 'Deux']) {
    expect(ask(text, [], 'companion')).toBe(true)
    await says(proc, { type: 'system', subtype: 'init' })
    await says(proc, { type: 'result', result: `Réponse ${text}` })
    expect(claudeSnapshot('companion').running).toBeNull()
    expect(claudeSnapshot('companion').current.messages.at(-1)?.text).toBe(`Réponse ${text}`)
  }
  expect(spawned.length).toBe(before + 1)

  setMode('agent', 'companion')
  warmClaude('companion')
  expect(spawned.length).toBe(before + 2)
  expect(spawned.at(-1)?.args.slice(-2)[0]).toBe('--resume') // la conversation continue
  expect(proc?.stdin.writableEnded).toBe(true) // l'ancien finit tranquillement

  // Processus mort tout seul : la question suivante en lance un autre.
  spawned.at(-1)?.proc.emit('close', 1)
  expect(ask('Trois', [], 'companion')).toBe(true)
  expect(spawned.length).toBe(before + 3)
  spawned.at(-1)?.proc.emit('close', 0)
  setMode('question', 'companion')
})

test('ask : capture jointe avant le texte, jamais gardée dans la conversation', () => {
  ask('Montre', [], 'companion', { image: { data: 'QUJD', mimeType: 'image/jpeg' } })
  const run = spawned.at(-1)
  const sent = JSON.parse(String(run?.proc.stdin.read())) as { message: { content: unknown[] } }
  expect(sent.message.content).toMatchObject([
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } },
    { type: 'text' }
  ])
  expect(JSON.stringify(claudeSnapshot('companion').current)).not.toContain('QUJD')
  run?.proc.emit('close', 0)
})
