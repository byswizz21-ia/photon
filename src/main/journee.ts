// Widget « Ma journée » : journée de Cap (app d'organisation), lue en fond (src/main/feeds.ts) et
// gardée sur disque pour s'afficher tout de suite. Session chiffrée par Windows (safeStorage) dans
// cap/, hors de data/ (que l'interface peut lire), des profils et des exports. Jamais dans le
// journal ni vers l'interface : jetons, mot de passe.
import { app, net, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { dayKey } from '../shared/day'
import { capOrigin, parseJour, type JourneeState, type JourPayload } from '../shared/journee'
import { backgroundFeed } from './feeds'
import { pending, readJson, writeJson } from './store'
import { num, obj, str } from './web'
import { send } from './window'

const REFRESH_MS = 5 * 60_000
const MARGIN_MS = 60_000 // jeton renouvelé 1 min avant sa fin
const TIMEOUT_MS = 15_000
const MAX_CHARS = 1_000_000
const TOKEN = /^[\x21-\x7e]{1,8192}$/ // tient dans un en-tête HTTP

interface Session {
  origin: string
  access: string
  refresh: string
  expiresAt: number // ms
}

// Cap a répondu, mais pas ce qu'on attend (status 0 : réponse illisible). Toute autre erreur = réseau.
class CapError extends Error {
  constructor(
    message: string,
    readonly status = 0
  ) {
    super(message)
  }
}

const sessionFile = (): string => join(app.getPath('userData'), 'cap', 'session.json')
const dayFile = (): string => join(app.getPath('userData'), 'cap', 'jour.json')

let session: Session | null = null
let epoch = 0 // change à chaque connexion ou déconnexion : une réponse d'avant est ignorée
let cleanup: Promise<unknown> = Promise.resolve() // effacement des fichiers après déconnexion
const state: JourneeState = {
  connected: false,
  remembered: true,
  url: '',
  day: null,
  updatedAt: null,
  error: null
}

function update(patch: Partial<JourneeState>): void {
  Object.assign(state, patch, { connected: session !== null })
  send('photon:journeeChanged', { ...state })
}

export const journee = (): JourneeState => ({ ...state })

// Une requête à la fois : un seul renouvellement de jeton (Supabase refuse un jeton déjà utilisé),
// et une lecture partie avant une case cochée ne peut pas l'écraser en arrivant après.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run)
  queue = next.catch(() => undefined)
  return next
}

// --- Fichiers ---

const parseSecret = (raw: unknown): { secret: string } => {
  const secret = str(obj(raw)['secret'])
  if (!secret) throw new Error('session illisible')
  return { secret }
}

const parseKept = (raw: unknown): { updatedAt: number; day: JourPayload } => {
  const updatedAt = num(obj(raw)['updatedAt'])
  if (updatedAt === null) throw new Error('date absente')
  return { updatedAt, day: parseJour(obj(raw)['day']) }
}

function parseSession(raw: unknown): Session {
  const { origin, access, refresh, expiresAt } = obj(raw)
  const checked = capOrigin(origin)
  if (!checked || !TOKEN.test(str(access)) || !TOKEN.test(str(refresh)) || num(expiresAt) === null)
    throw new CapError('Réponse de Cap illisible')
  return {
    origin: checked,
    access: str(access),
    refresh: str(refresh),
    expiresAt: expiresAt as number
  }
}

const remove = async (file: string): Promise<void> => {
  await pending(file)
  for (const path of [file, `${file}.bak`])
    await fs.rm(path, { force: true, maxRetries: 3 }).catch(() => undefined)
}

// Chiffrement indisponible : rien n'est écrit, la connexion ne vit que jusqu'à la fermeture.
async function storeSession(): Promise<void> {
  const saved = session
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('indisponible')
    const secret = (await safeStorage.encryptStringAsync(JSON.stringify(saved))).toString('base64')
    if (session !== saved) return // déconnecté entre-temps
    await writeJson(sessionFile(), { secret }, parseSecret)
    state.remembered = true
  } catch {
    console.warn('[photon] session Cap non enregistrée')
    state.remembered = false
    if (session === saved) await remove(sessionFile()) // l'ancien jeton ne sert plus
  }
}

// Au démarrage : session et dernière journée, sans appel réseau.
export async function loadJournee(): Promise<void> {
  const { secret } = await readJson(sessionFile(), parseSecret, () => ({ secret: '' }))
  if (!secret) return
  try {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(secret, 'base64'))
    session = parseSession(JSON.parse(result))
  } catch {
    console.warn('[photon] session Cap illisible : reconnexion nécessaire')
    return
  }
  const kept = await readJson<ReturnType<typeof parseKept> | null>(dayFile(), parseKept, () => null)
  Object.assign(state, { connected: true, url: session.origin, ...kept })
}

// Déconnexion : tout ce qui vient du compte est effacé.
function forget(error: string | null): void {
  epoch++
  session = null
  cleanup = Promise.all([remove(sessionFile()), remove(dayFile())])
  update({ day: null, updatedAt: null, error, remembered: true })
}

// --- Réseau ---

async function request(
  origin: string,
  path: string,
  { token, body }: { token?: string; body?: object }
): Promise<unknown> {
  const response = await net.fetch(`${origin}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error', // ni mot de passe ni jeton vers une autre adresse
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!response.ok) throw new CapError(`Cap a répondu ${response.status}`, response.status)
  const text = await response.text()
  try {
    if (text.length > MAX_CHARS) throw new Error('trop gros')
    return JSON.parse(text) as unknown
  } catch {
    throw new CapError('Réponse de Cap illisible')
  }
}

async function openSession(origin: string, body: object): Promise<Session> {
  const json = obj(await request(origin, '/api/session', { body }))
  return parseSession({
    origin,
    access: json['access_token'],
    refresh: json['refresh_token'],
    expiresAt: (num(json['expires_at']) ?? NaN) * 1000
  })
}

const refused = (error: unknown): boolean => error instanceof CapError && error.status === 401

async function renew(old: Session): Promise<Session> {
  const at = epoch
  try {
    const next = await openSession(old.origin, { refresh_token: old.refresh })
    if (at !== epoch) throw new CapError('Déconnecté de Cap')
    session = next
    await storeSession() // tout de suite : l'ancien jeton de renouvellement est déjà périmé
    return next
  } catch (error) {
    if (refused(error) && at === epoch) forget('Session expirée : reconnecte-toi')
    throw error
  }
}

function readDay(json: unknown): JourPayload {
  try {
    return parseJour(json)
  } catch {
    throw new CapError('Réponse de Cap illisible')
  }
}

// GET (sans body) ou POST /api/jour ; jeton refusé : renouvelé puis réessayé une seule fois.
async function callDay(body?: object): Promise<void> {
  const at = epoch
  if (!session) throw new CapError('Déconnecté de Cap')
  let current = session
  const ask = (): Promise<unknown> =>
    request(current.origin, '/api/jour', { token: current.access, ...(body ? { body } : {}) })
  if (current.expiresAt - Date.now() < MARGIN_MS) current = await renew(current)
  const json = await ask().catch(async (error: unknown) => {
    if (!refused(error) || at !== epoch) throw error
    current = await renew(current)
    return ask()
  })
  const day = readDay(json)
  if (at !== epoch) throw new CapError('Déconnecté de Cap')
  const updatedAt = Date.now()
  update({ day, updatedAt, error: null })
  void writeJson(dayFile(), { updatedAt, day }, parseKept).catch(() =>
    console.warn('[photon] journée de Cap non enregistrée')
  )
}

const message = (error: unknown): string =>
  error instanceof CapError ? error.message : 'Hors ligne'

const refresh = (): Promise<void> =>
  serial(async () => {
    const at = epoch
    try {
      await callDay()
    } catch (error) {
      if (at === epoch) update({ error: message(error) })
      throw error
    }
  })

// Prochaine lecture : dans 5 min, ou juste après minuit pour changer de jour.
function nextRead(): number {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5)
  return Math.min(REFRESH_MS, midnight.getTime() - now.getTime())
}

const feed = backgroundFeed<never>({
  type: 'journee',
  key: () => (session ? 'cap' : null),
  load: async () => {
    await refresh()
    return []
  },
  every: nextRead
})

// --- Gestes de l'utilisateur ---

// Renvoie l'erreur à afficher, null si connecté.
export async function journeeLogin(
  address: unknown,
  email: unknown,
  password: unknown
): Promise<string | null> {
  const origin = capOrigin(address)
  if (!origin) return 'Adresse refusée : elle doit commencer par https://'
  const valid = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 1000
  if (!valid(email) || !valid(password)) return 'Email et mot de passe nécessaires'
  return serial(async () => {
    await cleanup
    try {
      const next = await openSession(origin, { email: email.trim(), password })
      epoch++
      session = next
    } catch (error) {
      if (refused(error)) return 'Email ou mot de passe refusé'
      return error instanceof CapError ? error.message : 'Cap injoignable : vérifie l’adresse'
    }
    await storeSession()
    update({ url: origin, day: null, updatedAt: null, error: null })
    feed.reset() // première lecture tout de suite
    return null
  })
}

export async function journeeLogout(): Promise<void> {
  forget(null)
  await cleanup
}

// Bouton « Actualiser » : l'échec se lit dans l'état.
export const journeeRefresh = (): Promise<void> => refresh().catch(() => undefined)

// Coche ou décoche une tâche ou une habitude de la journée affichée. Renvoie l'erreur, null si fait.
export function journeeCheck(action: unknown, id: unknown, done: unknown): Promise<string | null> {
  return serial(async () => {
    const items = action === 'task' ? state.day?.tasks : action === 'habit' ? state.day?.habits : []
    if (typeof done !== 'boolean' || !items?.some((item) => item.id === id)) return 'Action refusée'
    // Cap coche une habitude pour aujourd'hui : jamais depuis la journée d'hier.
    if (state.day?.date !== dayKey(new Date())) return 'Journée pas à jour : rien n’a été coché'
    const at = epoch
    try {
      await callDay({ action, id, done })
      return null
    } catch (error) {
      if (at !== epoch) return state.error ?? 'Déconnecté de Cap'
      if (!(error instanceof CapError)) update({ error: message(error) })
      return `${message(error)} : modification annulée`
    }
  })
}
