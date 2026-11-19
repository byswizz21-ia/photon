// Point d'entrée local (src/main/bridge.ts) : réglages, validation des requêtes, alertes Claude
// Code et blocs à copier. Logique pure, partagée avec l'interface et testée.

export interface BridgeSettings {
  enabled: boolean // désactivé par défaut : aucun port ouvert tant qu'on ne l'active pas
  port: number
  token: string // 64 caractères hexadécimaux (32 octets), '' = pas encore créé
}

export const DEFAULT_BRIDGE_PORT = 47615
export const MAX_BODY_BYTES = 16 * 1024

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isToken = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
const isPort = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1024 && v <= 65535

export function parseBridge(v: unknown): BridgeSettings {
  if (!isObject(v)) return { enabled: false, port: DEFAULT_BRIDGE_PORT, token: '' }
  return {
    enabled: v.enabled === true,
    port: isPort(v.port) ? v.port : DEFAULT_BRIDGE_PORT,
    token: isToken(v.token) ? v.token : ''
  }
}

// Texte d'un script : coupé, sans caractères de contrôle.
function text(v: unknown, max: number): string {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  return (
    String(v)
      // eslint-disable-next-line no-control-regex -- on retire justement les caractères de contrôle
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .trim()
      .slice(0, max)
  )
}

// --- POST /notify {title, body?, source?, sticky?} ---
export interface NotifyRequest {
  title: string
  body: string
  sticky: boolean
}

export function parseNotifyRequest(raw: unknown): NotifyRequest | null {
  if (!isObject(raw)) return null
  const title = text(raw.title, 120)
  if (!title) return null
  const source = text(raw.source, 40)
  return {
    title: source ? `${source} · ${title}` : title,
    body: text(raw.body, 500),
    sticky: raw.sticky === true
  }
}

// --- POST /tile {id, label, value, color?} : widget « Tuiles » ---
export interface Tile {
  id: string
  label: string
  value: string
  color: string | null // '#rrggbb'
  updatedAt: number // ms
}

export const MAX_TILES = 30
const isTileId = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]{1,40}$/.test(v)
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export function parseTileRequest(raw: unknown, now: number): Tile | null {
  if (!isObject(raw) || !isTileId(raw.id)) return null
  const value = text(raw.value, 40)
  if (!value) return null
  return {
    id: raw.id,
    label: text(raw.label, 40) || raw.id,
    value,
    color: isHex(raw.color) ? raw.color.toLowerCase() : null,
    updatedAt: now
  }
}

// Fichier tiles.json : liste validée, tuiles invalides ignorées.
export function parseTiles(raw: unknown): Tile[] {
  if (!Array.isArray(raw)) throw new Error('Tuiles : liste attendue')
  return raw
    .map((t: unknown) =>
      isObject(t) ? parseTileRequest(t, typeof t.updatedAt === 'number' ? t.updatedAt : 0) : null
    )
    .filter((t) => t !== null)
    .slice(0, MAX_TILES)
}

// Remplace la tuile du même id (gardée à sa place), sinon l'ajoute ; la plus ancienne part.
export function upsertTile(tiles: Tile[], tile: Tile): Tile[] {
  if (tiles.some((t) => t.id === tile.id)) return tiles.map((t) => (t.id === tile.id ? tile : t))
  const next = [...tiles, tile]
  if (next.length <= MAX_TILES) return next
  const oldest = next.reduce((a, b) => (b.updatedAt < a.updatedAt ? b : a))
  return next.filter((t) => t !== oldest)
}

// --- POST /claude : JSON reçu sur l'entrée standard d'un hook Claude Code ---
export type AgentState = 'waiting' | 'done' | 'working'

export interface AgentSession {
  id: string // session_id
  folder: string // nom du dossier de travail
  state: AgentState
  since: number // ms, début de l'état actuel
  message: string // dernier message de Claude Code (« Claude needs your permission… »)
}

export interface HookEvent {
  session: string
  folder: string
  event: 'Notification' | 'Stop' | 'UserPromptSubmit' | 'SessionEnd'
  type: string // notification_type (permission_prompt, idle_prompt…), '' sinon
  message: string
}

const HOOK_EVENTS = ['Notification', 'Stop', 'UserPromptSubmit', 'SessionEnd'] as const

// « /mnt/c/Users/caca/projet » ou « C:\Users\caca\projet » → « projet ».
export const folderName = (cwd: string): string =>
  cwd
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .pop() ||
  cwd ||
  'Claude Code'

export function parseHook(raw: unknown): HookEvent | null {
  if (!isObject(raw)) return null
  const event = HOOK_EVENTS.find((e) => e === raw.hook_event_name)
  const session = text(raw.session_id, 100)
  if (!event || !session) return null
  return {
    session,
    folder: text(folderName(text(raw.cwd, 500)), 60),
    event,
    type: text(raw.notification_type, 40),
    message: text(raw.message, 300)
  }
}

export const MAX_SESSIONS = 12

// Nouvel état des sessions, et l'alerte à montrer (null : rien). « idle_prompt » arrive
// une minute après « Stop » : la session est déjà marquée finie, pas de 2e alerte.
export function applyHook(
  sessions: AgentSession[],
  hook: HookEvent,
  now: number
): { sessions: AgentSession[]; alert: string | null } {
  const others = sessions.filter((s) => s.id !== hook.session)
  if (hook.event === 'SessionEnd') return { sessions: others, alert: null }
  const old = sessions.find((s) => s.id === hook.session)
  const state: AgentState =
    hook.event === 'Stop' ? 'done' : hook.event === 'UserPromptSubmit' ? 'working' : 'waiting'
  if (hook.event === 'Notification' && hook.type === 'idle_prompt' && old?.state === 'done') {
    return { sessions, alert: null }
  }
  const session: AgentSession = {
    id: hook.session,
    folder: hook.folder,
    state,
    since: old?.state === state ? old.since : now,
    message: hook.event === 'Notification' ? hook.message : ''
  }
  const alert =
    state === 'waiting'
      ? `${hook.folder} attend ta réponse`
      : state === 'done'
        ? `${hook.folder} a fini`
        : null
  return { sessions: [session, ...others].slice(0, MAX_SESSIONS), alert }
}

// Limite de débit simple : `max` requêtes par fenêtre glissante de `ms`.
export function rateLimiter(max: number, ms: number): (now: number) => boolean {
  let times: number[] = []
  return (now) => {
    times = times.filter((t) => now - t < ms)
    if (times.length >= max) return false
    times.push(now)
    return true
  }
}

// --- Blocs prêts à copier (Réglages › Point d'entrée local) ---
const url = (port: number, route: string): string => `http://127.0.0.1:${port}/${route}`

export const powershellExample = (port: number, token: string): string =>
  `$h = @{ Authorization = 'Bearer ${token}' }\n` +
  `$b = @{ title = 'Sauvegarde finie'; body = '12 Go copiés'; source = 'Mon script' } | ConvertTo-Json\n` +
  `Invoke-RestMethod -Method Post -Uri ${url(port, 'notify')} -Headers $h -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($b))\n\n` +
  `# Tuile : même appel vers /tile avec @{ id = 'ventes'; label = 'Ventes'; value = '42'; color = '#6ef2c2' }`

// Commande PowerShell du hook : relaie l'entrée standard (JSON de Claude Code) à Photon.
// UTF-8 imposé (dossiers accentués), 3 s au plus, silencieuse si Photon est fermé.
const hookScript = (port: number, token: string): string =>
  `[Console]::InputEncoding = [Text.UTF8Encoding]::new($false); ` +
  `$b = [Console]::In.ReadToEnd(); ` +
  `try { Invoke-RestMethod -Method Post -Uri ${url(port, 'claude')} -Headers @{ Authorization = 'Bearer ${token}' } ` +
  `-ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($b)) -TimeoutSec 3 | Out-Null } catch {}`

// windows : Claude Code lancé sous Windows, hook exécuté par PowerShell.
// wsl : Claude Code lancé dans WSL ; 127.0.0.1 de Windows n'y répond pas, on passe donc par
// powershell.exe (interop WSL). Apostrophes : le script ne contient que des guillemets
// simples PowerShell, remplacés pour bash par '"'"'.
export function hookSettings(port: number, token: string, variant: 'windows' | 'wsl'): string {
  const script = hookScript(port, token)
  const handler =
    variant === 'windows'
      ? { type: 'command', shell: 'powershell', command: script, async: true }
      : {
          type: 'command',
          command: `powershell.exe -NoProfile -NonInteractive -Command '${script.replace(/'/g, `'"'"'`)}'`,
          async: true
        }
  const group = [{ hooks: [handler] }]
  return JSON.stringify(
    { hooks: { Notification: group, Stop: group, UserPromptSubmit: group, SessionEnd: group } },
    null,
    2
  )
}
