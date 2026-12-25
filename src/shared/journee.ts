// Widget « Ma journée » : la journée de Cap (app d'organisation). Type et contrôle de la réponse de
// GET /api/jour, section en cours, cases cochées en attente. Pur : utilisé des deux côtés du pont.

export type BlockKind = 'fixed' | 'free' | 'work'

// Copie du type JourPayload de Cap (src/types.ts) : Cap ajoute des champs, n'en renomme jamais.
export interface JourPayload {
  version: 1
  date: string // « 2026-12-22 »
  blocks: {
    id: string
    start: string // « 09:00 »
    end: string // jusqu'à « 24:00 »
    title: string
    kind: BlockKind
    text: string | null
    tasks: {
      id: string
      title: string
      done: boolean
      important: boolean
      start: string
      end: string
    }[]
  }[]
  overflow: string[] // tâches sans place aujourd'hui (ids aussi présents dans tasks)
  tasks: {
    id: string
    title: string
    done: boolean
    important: boolean
    estimate_min: number | null
  }[]
  habits: { id: string; title: string; done: boolean; month_pct: number | null; streak: number }[]
  tasks_pct: number | null
}

export type JourBlock = JourPayload['blocks'][number]
export type CheckAction = 'task' | 'habit'

// Ce que l'interface reçoit : jamais un jeton.
export interface JourneeState {
  connected: boolean
  remembered: boolean // false : jeton impossible à chiffrer, connexion perdue à la fermeture
  url: string // adresse de Cap ; '' si inconnue
  day: JourPayload | null // dernière journée connue
  updatedAt: number | null // ms
  error: string | null // dernière lecture en échec : lecture seule
}

const MAX_ITEMS = 500
const MAX_TEXT = 20_000

type Json = Record<string, unknown>

function object(v: unknown): Json {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('objet attendu')
  return v as Json
}

function list<T>(v: unknown, item: (o: Json) => T): T[] {
  if (!Array.isArray(v) || v.length > MAX_ITEMS) throw new Error('liste attendue')
  return v.map((o) => item(object(o)))
}

function text(v: unknown): string {
  if (typeof v !== 'string' || v.length > MAX_TEXT) throw new Error('texte attendu')
  return v
}

function id(v: unknown): string {
  if (text(v) === '') throw new Error('identifiant vide')
  return v as string
}

function bool(v: unknown): boolean {
  if (typeof v !== 'boolean') throw new Error('booléen attendu')
  return v
}

function positive(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error('nombre attendu')
  return v
}

const optional = <T>(v: unknown, read: (v: unknown) => T): T | null => (v === null ? null : read(v))

function matching(v: unknown, pattern: RegExp): string {
  if (typeof v !== 'string' || !pattern.test(v)) throw new Error('date ou heure invalide')
  return v
}

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/

// Réponse de Cap → journée propre (champs inconnus retirés). Lève une erreur au moindre champ
// invalide : on garde alors la journée d'avant plutôt qu'une journée à moitié fausse.
export function parseJour(raw: unknown): JourPayload {
  const o = object(raw)
  if (o['version'] !== 1) throw new Error('version inconnue')
  const base = (t: Json): { id: string; title: string; done: boolean } => ({
    id: id(t['id']),
    title: text(t['title']),
    done: bool(t['done'])
  })
  const overflow = o['overflow']
  if (!Array.isArray(overflow) || overflow.length > MAX_ITEMS) throw new Error('liste attendue')
  return {
    version: 1,
    date: matching(o['date'], DATE),
    blocks: list(o['blocks'], (b) => {
      const kind = b['kind']
      if (kind !== 'fixed' && kind !== 'free' && kind !== 'work')
        throw new Error('section inconnue')
      return {
        id: id(b['id']),
        start: matching(b['start'], TIME),
        end: matching(b['end'], TIME),
        title: text(b['title']),
        kind: kind as BlockKind,
        text: optional(b['text'], text),
        tasks: list(b['tasks'], (t) => ({
          ...base(t),
          important: bool(t['important']),
          start: matching(t['start'], TIME),
          end: matching(t['end'], TIME)
        }))
      }
    }).sort((a, b) => a.start.localeCompare(b.start)),
    overflow: overflow.map(id),
    tasks: list(o['tasks'], (t) => ({
      ...base(t),
      important: bool(t['important']),
      estimate_min: optional(t['estimate_min'], positive)
    })),
    habits: list(o['habits'], (h) => ({
      ...base(h),
      month_pct: optional(h['month_pct'], positive),
      streak: positive(h['streak'])
    })),
    tasks_pct: optional(o['tasks_pct'], positive)
  }
}

// Adresse saisie → origine de Cap. https seulement ; http pour cette machine (tests). null : refusée.
export function capOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const typed = raw.trim()
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`)
    if (url.username || url.password) return null
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null
  } catch {
    return null
  }
}

const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

// Section en cours (avec sa part écoulée, 0 à 1) et suivante, à l'heure locale.
export function nowAndNext(
  blocks: readonly JourBlock[],
  now: Date
): { current: JourBlock | null; elapsed: number; next: JourBlock | null } {
  const at = now.getHours() * 60 + now.getMinutes()
  const current = blocks.find((b) => minutes(b.start) <= at && at < minutes(b.end)) ?? null
  const next = blocks.find((b) => minutes(b.start) > at) ?? null
  const elapsed = current
    ? (at - minutes(current.start)) / (minutes(current.end) - minutes(current.start))
    : 0
  return { current, elapsed, next }
}

export const checkKey = (action: CheckAction, itemId: string): string => `${action}:${itemId}`

// Journée avec les cases cochées ici mais pas encore confirmées par Cap (clés de checkKey).
export function withChecks(day: JourPayload, checks: ReadonlyMap<string, boolean>): JourPayload {
  if (!checks.size) return day
  const apply =
    (action: CheckAction) =>
    <T extends { id: string; done: boolean }>(item: T): T => ({
      ...item,
      done: checks.get(checkKey(action, item.id)) ?? item.done
    })
  return {
    ...day,
    blocks: day.blocks.map((b) => ({ ...b, tasks: b.tasks.map(apply('task')) })),
    tasks: day.tasks.map(apply('task')),
    habits: day.habits.map(apply('habit'))
  }
}
