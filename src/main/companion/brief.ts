// Brief du matin du compagnon (V4 « Il aide ») : une fois par jour, le matin, il résume d'un coup
// la météo, l'agenda, les rappels, les tâches et les dépôts Git qui bougent. Déclenché au réveil du
// PC, au déverrouillage et une fois 2 min après le lancement ; jamais à l'ouverture de Photon.
import { powerMonitor } from 'electron'
import type { CompanionSettings } from '../../shared/model'
import { ask, claudeSnapshot, newConversation } from '../claude'
import { data } from '../data'
import { quietState, type Quiet } from '../focus'
import { mcpConfig } from '../mcp'
import { sharedLoad, sharedSave } from '../shared'
import { isVisible } from '../window'
import { bubbleOpen, openQuietly } from './brain'
import { bodyShown } from './window'

export const BRIEF_KEY = 'companion-brief' // données partagées : jour local du dernier brief
export const BRIEF_TEXT = 'Brief du matin' // ce que montre la conversation
export const BRIEF_PROMPT =
  'Fais-moi le brief du matin : un visuel chiffres (météo, rendez-vous, tâches…) puis 2 ' +
  'phrases courtes au plus, sans titres ni listes. Regarde avec tes ' +
  'outils : la météo (meteo), l’agenda du jour (agenda), les rappels et les tâches en cours ' +
  '(rappels, taches), les dépôts Git qui ont des changements (depots). Ne parle que de ce qui ' +
  'existe : saute sans le dire ce qui est vide, absent ou sans widget. Ne change rien.'
const FIRST_HOUR = 5
const LAST_HOUR = 12 // exclu : de 5 h à 11 h 59
const START_MS = 2 * 60_000 // après le lancement de Photon
const SETTLE_MS = 5_000 // après le réveil ou le déverrouillage : bureau et calques revenus
const DAY = /^\d{4}-\d{2}-\d{2}$/

// --- Logique pure (testée) ---

// Jour local AAAA-MM-JJ (pas toISOString : en UTC, 0 h 30 à Paris serait encore la veille).
export function localDay(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const parseBriefDay = (raw: unknown): string | null =>
  typeof raw === 'string' && DAY.test(raw) ? raw : null

export interface BriefCheck {
  settings: Pick<CompanionSettings, 'enabled' | 'chatter' | 'brief'>
  body: boolean // corps du compagnon affiché
  now: Date
  lastDay: string | null // jour du dernier brief
  photonVisible: boolean
  quiet: Quiet // plein écran ou Ne pas déranger
  open: boolean // bulle ouverte (conversation ou annonce)
  busy: boolean // une réponse de Claude en cours, barre ou bulle
  available: boolean // Claude Code installé
  tools: boolean // serveur MCP prêt : sans outils, rien à résumer
}

export function shouldBrief(c: BriefCheck): boolean {
  const { enabled, chatter, brief } = c.settings
  if (!brief || !enabled || chatter !== 'normal' || !c.body) return false
  const hour = c.now.getHours()
  if (hour < FIRST_HOUR || hour >= LAST_HOUR || c.lastDay === localDay(c.now)) return false
  if (c.photonVisible || c.quiet !== null || c.open) return false
  return !c.busy && c.available && c.tools
}

// --- Déclencheurs ---

let checking = false // réveil et déverrouillage arrivent souvent ensemble : un seul passage

// État du moment ; quiet et lastDay viennent d'appels asynchrones.
function current(now: Date, lastDay: string | null, quiet: Quiet): BriefCheck {
  const snap = claudeSnapshot('companion')
  return {
    settings: data.settings.companion,
    body: bodyShown(),
    now,
    lastDay,
    photonVisible: isVisible(),
    quiet,
    open: bubbleOpen(),
    busy: snap.running !== null,
    available: snap.available,
    tools: mcpConfig() !== null
  }
}

// Tout est vérifié avant d'interroger l'outil natif (quietState), puis revu après l'attente.
// Le jour est enregistré avant de lancer Claude : jamais deux briefs le même jour.
export async function tryBrief(clock: () => Date = () => new Date()): Promise<boolean> {
  if (checking) return false
  checking = true
  try {
    const lastDay = parseBriefDay(await sharedLoad(BRIEF_KEY))
    if (!shouldBrief(current(clock(), lastDay, null))) return false
    const quiet = await quietState()
    const now = clock()
    if (!shouldBrief(current(now, lastDay, quiet))) return false
    await sharedSave(BRIEF_KEY, localDay(now))
    newConversation('companion') // le brief ouvre sa propre conversation
    if (!ask(BRIEF_TEXT, [], 'companion', { prompt: BRIEF_PROMPT })) return false
    openQuietly()
    console.log('[photon] brief du matin')
    return true
  } finally {
    checking = false
  }
}

export function startBrief(): void {
  const run = (): void =>
    void tryBrief().catch((error: unknown) => console.warn('[photon] brief du matin :', error))
  const later = (ms: number) => (): void => void setTimeout(run, ms)
  powerMonitor.on('resume', later(SETTLE_MS))
  powerMonitor.on('unlock-screen', later(SETTLE_MS))
  later(START_MS)()
}
