// Barre Claude : Claude Code (claude -p) lancé côté Windows, réponse lue mot par mot (stream-json).
// Modes : Question = lecture seule (Read, Glob, Grep) ; Agent = agit sur le PC, chaque action
// demandée à l'utilisateur (Claude Code envoie can_use_tool, Photon répond) ; Bypass = agit sans
// demander, activé exprès et rendu au mode Question dès que Photon se cache.
// Réglages perso de Claude Code ignorés (hooks, MCP) : réponses neutres et ~1 s de démarrage en moins.
// Compagnon : outils de Photon en plus, servis par le serveur MCP local (mcp.ts) ; jamais demandés à
// Claude Code, c'est l'outil qui demande l'accord (requestApproval) quand il le faut.
// Deux sources (barre de Photon, bulle du compagnon) : une conversation courante et un mode chacune,
// un historique commun, une seule réponse à la fois pour tout Photon.
import { app } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import type {
  ClaudeApproval,
  ClaudeMessage,
  ClaudeMode,
  ClaudeSource,
  ClaudeState,
  Conversation
} from '../shared/api'
import { notify } from './notify'
import { agentOnlyTools, MCP_SERVER, mcpConfig } from './mcp'
import { describeAction } from './permission'
import { readJson, writeJson } from './store'
import { isVisible, send } from './window'

const EXE = join(homedir(), '.local', 'bin', 'claude.exe') // installateur officiel Windows
const READ_TOOLS = 'Read,Glob,Grep' // jamais demandés : sans effet sur le PC
const AGENT_TOOLS = `${READ_TOOLS},Edit,Write,Bash,PowerShell,WebFetch,WebSearch`
const BASE_PROMPT =
  "Tu réponds dans Photon, un panneau de widgets sur le bureau Windows de l'utilisateur. " +
  'Réponds en français, de façon concise, en Markdown simple. ' +
  'Écris en français la description de chaque commande que tu lances. '
const MODE_PROMPTS: Record<ClaudeMode, string> = {
  question: 'Tu peux lire les fichiers donnés mais tu ne modifies et ne lances rien.',
  agent:
    "Tu peux agir sur le PC (fichiers, commandes PowerShell) : chaque action est soumise à l'accord " +
    "de l'utilisateur, qui peut refuser.",
  bypass:
    'Tu peux agir sur le PC (fichiers, commandes PowerShell) sans confirmation. Sois prudent : rien ' +
    "d'irréversible (suppression, formatage, désinstallation) sans demande explicite."
}
// Consigne en plus pour la bulle du compagnon.
const COMPANION_PROMPT =
  'Tu es le compagnon de Photon, un petit personnage de lumière posé sur les fenêtres du bureau. ' +
  "Tes réponses s'affichent dans une petite bulle : sois bref et condensé, 2 phrases courtes au " +
  "plus (30 mots environ), l'essentiel d'abord. Pas d'introduction, pas de politesse, ne répète " +
  'pas la question, pas de titres ni de tableaux ; une liste de 3 points courts au plus si besoin. ' +
  'Pour des chiffres (plusieurs valeurs, comparaison, évolution, pourcentage), montre un visuel ' +
  'plutôt que du texte : un bloc ```visuel contenant UNIQUEMENT du JSON, l’un de : ' +
  '{"type":"barres","titre":"…","unite":"%","donnees":[{"label":"Chrome","valeur":34}]} (8 au plus, ' +
  'comparer) ; {"type":"jauges","donnees":[{"label":"RAM","valeur":11,"max":16,"unite":"Go"}]} ' +
  '(4 au plus, part d’un total) ; {"type":"courbe","titre":"…","unite":"°C","donnees":[{"label":"8 h",' +
  '"valeur":4}]} (2 à 24 points, évolution) ; {"type":"chiffres","donnees":[{"label":"Dehors",' +
  '"valeur":12,"unite":"°C","detail":"Nuageux"}]} (4 au plus, valeurs clés). Le visuel remplace ' +
  'les chiffres dans le texte : ne les répète pas.'
// Seulement si le serveur MCP tourne : sinon ces outils n'existent pas.
const COMPANION_TOOLS_PROMPT =
  `Préfère tes outils ${MCP_SERVER} (mcp__${MCP_SERVER}__…) à PowerShell : plus sûrs et plus rapides. ` +
  "Quand tu parles d'une fenêtre ou d'un endroit de l'écran, appelle fenetres puis va vers lui " +
  '(aller_vers) ou montre-le (montrer). Prends une émotion (emotion) quand ça colle à ce que tu ' +
  'dis. Capture (capture) seulement quand il parle de ce qu’il voit (« regarde », « cette ' +
  'erreur », « ça » à l’écran), puis lis l’image rendue avec Read. Quand il dit « corrige », ' +
  '« traduis », « résume », « ce texte » ou « ça » sans donner le texte, lis le presse-papier ' +
  '(presse_papier), écris-y le résultat et dis-lui qu’il est dans le presse-papier. Rappels ' +
  '(rappel) : convertis « dans 20 min », « à 18 h », « demain matin » (9 h) en date locale ' +
  'AAAA-MM-JJTHH:mm (ou dans_minutes). Quand il demande de noter : taches pour une chose à ' +
  'faire, note pour le reste. « Mon PC rame » : processus (et temperatures) ; « le port 3000 est ' +
  "pris » : ports. Ces outils te sont permis même quand tu ne lances rien d'autre. Même après " +
  'avoir agi, toujours 2 phrases courtes au plus, et un visuel pour les chiffres.'
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MODES: readonly string[] = ['question', 'agent', 'bypass']
const MAX_CONVERSATIONS = 30
const MAX_FILES = 10
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const PUSH_MS = 50 // envoi de l'état à l'interface au plus toutes les 50 ms pendant une réponse
// Un appel MCP attend au plus 10 min (MCP_TOOL_TIMEOUT, sinon 60 s pour un serveur HTTP) ; la carte
// d'accord expire un peu avant : une action acceptée trop tard ne partirait plus sans Claude.
const MCP_TOOL_MS = 10 * 60_000
const APPROVAL_MS = MCP_TOOL_MS - 30_000

const folder = (): string => join(app.getPath('userData'), 'claude')
const historyFile = (): string => join(folder(), 'conversations.json')

const blank = (source: ClaudeSource): Conversation => ({
  id: randomUUID(),
  title: '',
  updatedAt: Date.now(),
  started: false,
  messages: [],
  source
})

// Appels venus de l'IPC : toute valeur inconnue vaut la barre de Photon.
const sourceOf = (v: unknown): ClaudeSource => (v === 'companion' ? 'companion' : 'photon')

let history: Conversation[] = [] // conversations avec au moins une question, récentes d'abord
const current: Record<ClaudeSource, Conversation> = {
  photon: blank('photon'),
  companion: blank('companion')
}
// Jamais enregistrés : Photon redémarre en mode Question (le compagnon reçoit son réglage de brain.ts).
const modes: Record<ClaudeSource, ClaudeMode> = { photon: 'question', companion: 'question' }
let child: ChildProcess | null = null
let running: ClaudeSource | null = null // source de la réponse en cours
let runningMode: ClaudeMode | null = null // mode de la réponse en cours (fixé au lancement)
let answering: ClaudeMessage | null = null // message de Claude en train de s'écrire
let pushTimer: NodeJS.Timeout | null = null
let stop = (): void => {} // interrompt la réponse en cours
// Actions en attente d'accord (Claude peut en demander plusieurs à la fois), la première affichée.
let approvals: ClaudeApproval[] = []
let reply: (id: string, allow: boolean) => void = () => {} // control_request de Claude Code
const waiting = new Map<string, (allow: boolean) => void>() // accords demandés par nos outils MCP
const listeners = new Set<() => void>()

// État de la barre de Photon : occupée par toute réponse, accord seulement pour les siennes.
export function claudeState(): ClaudeState {
  return {
    available: existsSync(EXE),
    busy: child !== null,
    mode: modes.photon,
    approval: running === 'photon' ? (approvals[0] ?? null) : null,
    current: current.photon,
    history: history.map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
  }
}

export interface ClaudeSnapshot {
  available: boolean
  running: ClaudeSource | null // source de la réponse en cours, null si aucune
  mode: ClaudeMode
  approval: ClaudeApproval | null // seulement si la réponse en cours vient de cette source
  current: Conversation
}

export function claudeSnapshot(source: ClaudeSource): ClaudeSnapshot {
  const from = sourceOf(source)
  return {
    available: existsSync(EXE),
    running,
    mode: modes[from],
    approval: running === from ? (approvals[0] ?? null) : null,
    current: current[from]
  }
}

// Appelé à chaque envoi d'état (au plus toutes les 50 ms pendant une réponse).
export function onClaudeChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Pendant une réponse, plusieurs morceaux par envoi ; `now` pour les changements d'état.
function push(now = false): void {
  if (now) {
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = null
    send('photon:claude', claudeState())
    for (const listener of listeners) listener()
    return
  }
  pushTimer ??= setTimeout(() => push(true), PUSH_MS)
}

// --- Conversations enregistrées ---

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)

function parseMessage(v: unknown): ClaudeMessage | null {
  if (!isObject(v) || (v.role !== 'user' && v.role !== 'assistant')) return null
  const message: ClaudeMessage = { role: v.role, text: str(v.text) }
  if (Array.isArray(v.files)) message.files = v.files.filter((f) => typeof f === 'string')
  if (typeof v.error === 'string') message.error = v.error
  return message
}

// Source gardée seulement si valide ; absente = barre de Photon.
export function parseConversation(v: unknown): Conversation | null {
  if (!isObject(v) || typeof v.id !== 'string' || !Array.isArray(v.messages)) return null
  return {
    id: v.id,
    title: str(v.title),
    updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : 0,
    started: v.started === true,
    messages: v.messages.map(parseMessage).filter((m) => m !== null),
    ...(v.source === 'photon' || v.source === 'companion' ? { source: v.source } : {})
  }
}

export function parseHistory(raw: unknown): Conversation[] {
  if (!Array.isArray(raw)) throw new Error('JSON invalide : liste attendue')
  return raw.map(parseConversation).filter((c) => c !== null)
}

export async function loadClaude(): Promise<void> {
  history = await readJson(historyFile(), parseHistory, () => [])
  app.on('will-quit', () => child?.kill())
}

function save(conversation: Conversation): void {
  history = [conversation, ...history.filter((c) => c.id !== conversation.id)].slice(
    0,
    MAX_CONVERSATIONS
  )
  void writeJson(historyFile(), history, parseHistory)
}

// Bloqué seulement pendant une réponse de cette source (sa conversation est en train de s'écrire).
export function newConversation(source: ClaudeSource = 'photon'): void {
  const from = sourceOf(source)
  if (running === from) return
  current[from] = blank(from)
  push(true)
}

// Reprend une conversation de l'historique, quelle que soit la source qui l'a commencée.
export function openConversation(id: unknown, source: ClaudeSource = 'photon'): void {
  const from = sourceOf(source)
  const found = history.find((c) => c.id === id)
  if (running === from || !found) return
  current[from] = found
  push(true)
}

// --- Question ---

// Fichiers joints : chemins locaux existants seulement (pas de chemin réseau \\serveur).
export function validFiles(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((p): p is string => typeof p === 'string' && isAbsolute(p) && !p.startsWith('\\\\'))
    .filter((p) => existsSync(p))
    .slice(0, MAX_FILES)
}

const PHOTON_TOOL = `mcp__${MCP_SERVER}__`

// Outils du compagnon (mcp.ts) : ce qu'il dit faire dans la bulle.
function photonActivity(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'fenetres':
      return 'Je regarde tes fenêtres…'
    case 'aller_vers':
      return 'J’arrive…'
    case 'montrer':
      return 'Regarde ici…'
    case 'commande':
      return 'Commande en cours…'
    case 'ouvrir':
      return typeof input.cible === 'string' && input.cible.trim()
        ? `J’ouvre ${input.cible.trim().slice(0, 40)}…`
        : 'J’ouvre…'
    case 'musique':
      return 'Je m’occupe de la musique…'
    case 'pomodoro':
      return 'Je règle le pomodoro…'
    case 'profil':
      return typeof input.nom === 'string' ? 'Je change de profil…' : 'Je regarde tes profils…'
    case 'capture':
      return 'Je regarde ton écran…'
    case 'presse_papier':
      return input.action === 'ecrire'
        ? 'Je le mets dans ton presse-papier…'
        : 'Je lis ton presse-papier…'
    case 'systeme':
      return 'Je regarde ton PC…'
    case 'processus':
      return 'Je regarde tes processus…'
    case 'temperatures':
      return 'Je prends la température…'
    case 'ports':
      return 'Je regarde les ports…'
    case 'fermer_processus':
      return 'Je ferme le processus…'
    case 'fermer_port':
      return 'Je libère le port…'
    case 'taches':
      if (input.action === 'ajouter') return 'Je note…'
      return input.action === 'cocher' ? 'Je coche…' : 'Je regarde ta to-do…'
    case 'note':
      return 'Je note…'
    case 'rappel':
      return 'Je programme le rappel…'
    case 'rappels':
      return input.action === 'annuler' ? 'J’annule le rappel…' : 'Je regarde tes rappels…'
    case 'agenda':
      return 'Je regarde l’agenda…'
    case 'meteo':
      return 'Je regarde la météo…'
    case 'depots':
      return 'Je regarde tes dépôts…'
    default:
      return 'Réflexion…' // emotion et outils à venir : rien à annoncer
  }
}

// Ce que fait Claude pendant qu'il n'écrit pas encore.
export function activity(tool: string, input: Record<string, unknown>): string {
  if (tool.startsWith(PHOTON_TOOL)) return photonActivity(tool.slice(PHOTON_TOOL.length), input)
  const file = typeof input.file_path === 'string' ? basename(input.file_path) : ''
  if (tool === 'Read') return file ? `Lecture de ${file}…` : 'Lecture…'
  if (tool === 'Edit' || tool === 'Write') return file ? `Écriture de ${file}…` : 'Écriture…'
  if (tool === 'Bash' || tool === 'PowerShell') return 'Commande en cours…'
  if (tool.startsWith('Web')) return 'Recherche sur le web…'
  return 'Recherche dans les fichiers…'
}

// Date et heure locales lisibles (« samedi 2026-12-13 08:05 ») : de quoi convertir « à 18 h ».
export function localStamp(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  return `${WEEKDAYS[now.getDay()]} ${day} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

// Consignes données à Claude Code : base, mode, puis celle du compagnon s'il pose la question
// (et celle de ses outils s'il les a). Fixes : l'heure part avec la question (withClock), sinon
// les consignes changeraient chaque minute et Claude Code relirait toute la conversation.
export function systemPrompt(mode: ClaudeMode, source: ClaudeSource, tools = false): string {
  const prompt = BASE_PROMPT + MODE_PROMPTS[mode]
  if (source !== 'companion') return prompt
  return tools
    ? `${prompt} ${COMPANION_PROMPT} ${COMPANION_TOOLS_PROMPT}`
    : `${prompt} ${COMPANION_PROMPT}`
}

// Heure locale en tête de la question du compagnon (rappels, agenda, brief).
export const withClock = (prompt: string, now = new Date()): string =>
  `(Maintenant : ${localStamp(now)}.)\n${prompt}`

export interface ClaudeArgsOptions {
  mode: ClaudeMode
  prompt: string // consigne système (systemPrompt)
  resume: boolean // session déjà créée par Claude Code
  id: string // id de la conversation = id de session
  // Outils de Photon (compagnon) : config JSON du serveur MCP, outils masqués (mode Question).
  mcp?: { config: string; disallowed: string[] }
}

// Arguments de claude.exe ; la question passe par l'entrée standard.
// --mcp-config, --allowedTools et --disallowedTools prennent plusieurs valeurs : chacun est suivi
// d'une autre option, jamais d'une valeur libre.
export function claudeArgs({ mode, prompt, resume, id, mcp }: ClaudeArgsOptions): string[] {
  return [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--strict-mcp-config', // seul notre serveur, s'il est donné
    ...(mcp ? ['--mcp-config', mcp.config] : []),
    '--setting-sources',
    '',
    '--tools',
    mode === 'question' ? READ_TOOLS : AGENT_TOOLS,
    '--allowedTools',
    // Nos outils ne sont jamais demandés à Claude Code : l'outil demande lui-même (requestApproval).
    mcp ? `${READ_TOOLS},${PHOTON_TOOL}*` : READ_TOOLS,
    ...(mcp?.disallowed.length ? ['--disallowedTools', mcp.disallowed.join(',')] : []),
    // stdio : Claude Code demande chaque autre action à Photon (control_request can_use_tool).
    ...(mode === 'bypass'
      ? ['--permission-mode', 'bypassPermissions']
      : ['--permission-prompt-tool', 'stdio']),
    '--append-system-prompt',
    prompt,
    ...(resume ? ['--resume', id] : ['--session-id', id])
  ]
}

// Compagnon : Question ou Agent seulement.
export function setMode(raw: unknown, source: ClaudeSource = 'photon'): void {
  const from = sourceOf(source)
  if (typeof raw !== 'string' || !MODES.includes(raw)) return
  modes[from] = raw as ClaudeMode
  push(true)
}

// Photon caché : le mode Bypass ne survit pas (une réponse déjà lancée garde ses droits).
export function leaveBypass(): void {
  if (modes.photon !== 'bypass') return
  modes.photon = 'question'
  push(true)
}

// Statut du message pendant les accords.
function approvalStatus(): void {
  if (answering)
    answering.status = approvals.length ? 'En attente de ton accord…' : 'Action en cours…'
  push(true)
}

export function answerApproval(id: unknown, allow: unknown): void {
  if (typeof id !== 'string' || !approvals.some((a) => a.id === id)) return
  if (waiting.has(id)) settleApproval(id, allow === true)
  else reply(id, allow === true)
}

function settleApproval(id: string, allow: boolean): void {
  const resolve = waiting.get(id)
  if (!resolve) return
  waiting.delete(id)
  approvals = approvals.filter((a) => a.id !== id)
  approvalStatus()
  resolve(allow)
}

// Accord demandé par un outil du compagnon (mcp.ts) : carte dans la bulle, comme celles de Claude
// Code. Refusé hors d'une réponse du compagnon ou en mode Question ; Bypass : accepté sans carte.
// Réponse finie, interrompue, ou carte restée sans réponse (APPROVAL_MS) : refusé.
export function requestApproval(action: { title: string; detail: string }): Promise<boolean> {
  if (running !== 'companion' || runningMode === null || runningMode === 'question') {
    return Promise.resolve(false)
  }
  if (runningMode === 'bypass') return Promise.resolve(true)
  const id = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => settleApproval(id, false), APPROVAL_MS)
    waiting.set(id, (allow) => {
      clearTimeout(timer)
      resolve(allow)
    })
    approvals = [...approvals, { id, title: action.title, detail: action.detail }]
    approvalStatus()
  })
}

// Garde du serveur MCP : outils seulement pendant une réponse du compagnon, ceux d'action
// (agentOnly) jamais en mode Question (Claude Code les masque déjà ; double sécurité).
export function companionCanUse(tool: { agentOnly: boolean }): boolean {
  return running === 'companion' && (runningMode !== 'question' || !tool.agentOnly)
}

export interface AskOptions {
  prompt?: string // envoyé à Claude à la place du texte affiché (brief du matin)
}

// text : affiché dans la conversation ; options.prompt (si donné) : ce qui part à Claude.
export function ask(
  text: string,
  files: string[],
  source: ClaudeSource = 'photon',
  options: AskOptions = {}
): boolean {
  if (child || !existsSync(EXE) || !text.trim()) return false
  const from = sourceOf(source)
  const conversation = current[from]
  const runMode = modes[from]
  const answer: ClaudeMessage = { role: 'assistant', text: '', status: 'Réflexion…' }
  conversation.messages.push({ role: 'user', text, ...(files.length ? { files } : {}) }, answer)
  conversation.title ||= text.trim().replace(/\s+/g, ' ').slice(0, 60)
  conversation.updatedAt = Date.now()
  save(conversation)

  const said = options.prompt?.trim() ? options.prompt : text
  const asked = files.length
    ? `${said}\n\nFichiers joints :\n${files.map((f) => `- ${f}`).join('\n')}`
    : said
  // Compagnon : outils de Photon si le serveur tourne, sans ceux d'action en mode Question.
  const config = from === 'companion' ? mcpConfig() : null
  const prompt = config ? withClock(asked) : asked
  const mcp = config
    ? { config, disallowed: runMode === 'question' ? agentOnlyTools() : [] }
    : undefined
  const args = claudeArgs({
    mode: runMode,
    prompt: systemPrompt(runMode, from, mcp !== undefined),
    resume: conversation.started,
    id: conversation.id,
    mcp
  })

  let stopped = false
  let stderr = ''
  // Question : dossier de Photon ; Agent et Bypass travaillent depuis le dossier de l'utilisateur.
  const cwd = runMode === 'question' ? app.getPath('userData') : homedir()
  // Délai des outils MCP relevé : une carte d'accord peut attendre plusieurs minutes.
  const env = mcp ? { ...process.env, MCP_TOOL_TIMEOUT: String(MCP_TOOL_MS) } : process.env
  const proc = spawn(EXE, args, { cwd, env, windowsHide: true })
  child = proc
  running = from
  runningMode = runMode
  answering = answer
  const write = (message: unknown): void => void proc.stdin.write(`${JSON.stringify(message)}\n`)
  proc.stdin.on('error', () => {}) // processus déjà fini : rien à répondre
  // Par l'entrée standard : pas de limite de longueur ni de souci de guillemets.
  write({ type: 'user', message: { role: 'user', content: prompt } })

  const inputs = new Map<string, Record<string, unknown>>() // paramètres des actions en attente
  reply = (id, allow) => {
    const pending = inputs.get(id)
    inputs.delete(id)
    approvals = approvals.filter((a) => a.id !== id)
    const response = allow
      ? { behavior: 'allow', updatedInput: pending ?? {} }
      : { behavior: 'deny', message: "L'utilisateur a refusé cette action." }
    write({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })
    approvalStatus()
  }

  createInterface({ input: proc.stdout }).on('line', (line) => {
    let event: Record<string, unknown>
    try {
      event = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }
    if (event.type === 'result') proc.stdin.end() // fin de la réponse : Claude Code peut s'arrêter
    if (
      event.type === 'control_request' &&
      isObject(event.request) &&
      event.request.subtype === 'can_use_tool'
    ) {
      const id = str(event.request_id)
      const input = isObject(event.request.input) ? event.request.input : {}
      inputs.set(id, input)
      // Mode Question : aucune action possible, même si Claude en demande une.
      if (runMode === 'question') {
        reply(id, false)
        return
      }
      approvals = [...approvals, { id, ...describeAction(str(event.request.tool_name), input) }]
      answer.status = 'En attente de ton accord…'
      push(true)
      if (from === 'photon') notifyApproval() // le compagnon montre sa carte dans la bulle
      return
    }
    onEvent(conversation, answer, event)
  })
  proc.stderr.on('data', (chunk) => (stderr = (stderr + String(chunk)).slice(-500)))
  proc.on('error', (error) => (answer.error = `Claude Code introuvable (${error.message})`))
  proc.on('close', (code) => {
    child = null
    running = null
    runningMode = null
    answering = null
    approvals = []
    reply = () => {}
    // Accords demandés par nos outils encore en attente : refusés.
    const pending = [...waiting.values()]
    waiting.clear()
    for (const resolve of pending) resolve(false)
    delete answer.status
    if (stopped) answer.error = 'Réponse interrompue'
    else if (code !== 0 && !answer.error) {
      answer.error = stderr.trim().split('\n').at(-1) || `Claude Code arrêté (code ${code})`
    }
    conversation.updatedAt = Date.now()
    save(conversation)
    push(true)
  })
  stop = () => {
    stopped = true
    proc.kill()
  }
  push(true)
  return true
}

// Photon caché pendant une demande d'accord : notification Windows qui le rouvre.
function notifyApproval(): void {
  if (isVisible()) return
  notify('claude', { title: 'Claude attend ton accord', body: approvals[0]?.title ?? '' })
}

// Sans source : toute réponse ; avec : seulement si elle vient de là.
export function stopAnswer(source?: ClaudeSource): void {
  if (child && (source === undefined || source === running)) stop()
}

function onEvent(
  conversation: Conversation,
  answer: ClaudeMessage,
  event: Record<string, unknown>
): void {
  if (event.type === 'system' && event.subtype === 'init') {
    conversation.started = true
    return
  }
  if (event.type === 'stream_event' && isObject(event.event)) {
    const inner = event.event
    // Nouveau bloc de texte après un outil : on saute une ligne.
    if (inner.type === 'content_block_start' && answer.text && !answer.text.endsWith('\n\n')) {
      if (isObject(inner.content_block) && inner.content_block.type === 'text') {
        answer.text += '\n\n'
      }
    }
    if (
      inner.type === 'content_block_delta' &&
      isObject(inner.delta) &&
      inner.delta.type === 'text_delta'
    ) {
      answer.text += str(inner.delta.text)
      delete answer.status
      push()
    }
    return
  }
  if (
    event.type === 'assistant' &&
    isObject(event.message) &&
    Array.isArray(event.message.content)
  ) {
    for (const block of event.message.content) {
      if (isObject(block) && block.type === 'tool_use') {
        answer.status = activity(str(block.name), isObject(block.input) ? block.input : {})
        push()
      }
    }
    return
  }
  if (event.type === 'result') {
    if (event.is_error === true) answer.error = str(event.result, 'Erreur de Claude Code')
    else if (!answer.text) answer.text = str(event.result)
  }
}

// --- Capture collée ---

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

// Capture d'écran collée dans le champ : fichier PNG temporaire que Claude pourra lire.
export async function saveImage(raw: unknown): Promise<string | null> {
  if (!(raw instanceof Uint8Array) || raw.length > MAX_IMAGE_BYTES) return null
  if (!PNG_SIGNATURE.every((byte, i) => raw[i] === byte)) return null
  const dir = join(app.getPath('temp'), 'photon-claude')
  await fs.mkdir(dir, { recursive: true })
  const path = join(dir, `capture-${Date.now()}.png`)
  await fs.writeFile(path, raw)
  return path
}
