// Historique du presse-papiers (widget Presse-papiers, src/main/clipboard.ts) : format gardé sur le
// disque (clipboard/history.json) et règles pures (validation, limites, recherche), testées.

export type ClipKind = 'text' | 'link' | 'image' | 'files'

export interface ClipItem {
  id: string // 16 caractères hexadécimaux ; image : fichier clipboard/<id>.png
  kind: ClipKind
  text: string // texte ou lien ; '' pour une image ou des fichiers
  files: string[] // chemins copiés depuis l'Explorateur ; [] sinon
  at: number // dernière copie (ms)
  pinnedAt: number | null // épinglé (le plus récent d'abord) ; null : historique
}

// Envoyé au widget : miniature des images (data URL), null sinon.
export type ClipView = ClipItem & { thumb: string | null }

export type ClipFilter = 'all' | ClipKind

export const MAX_ITEMS = 100 // non épinglés
export const MAX_IMAGES = 20 // non épinglées (chacune est un fichier)
export const MAX_PINS = 30
export const MAX_TEXT = 20_000
export const MAX_FILES = 200
const MAX_PATH = 32_767

const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v)
const KINDS: ClipKind[] = ['text', 'link', 'image', 'files']

// Lien seul (rien d'autre copié avec) : http ou https.
export function isLink(text: string): boolean {
  const value = text.trim()
  if (value.length > 2048 || /\s/.test(value) || !/^https?:\/\//i.test(value)) return false
  try {
    return Boolean(new URL(value).hostname)
  } catch {
    return false
  }
}

function parseItem(raw: unknown): ClipItem | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const kind = KINDS.find((k) => k === r['kind'])
  const at = typeof r['at'] === 'number' && Number.isFinite(r['at']) ? r['at'] : 0
  const pinnedAt =
    typeof r['pinnedAt'] === 'number' && Number.isFinite(r['pinnedAt']) ? r['pinnedAt'] : null
  if (!isId(r['id']) || !kind) return null
  const text = typeof r['text'] === 'string' ? r['text'] : ''
  const files = Array.isArray(r['files'])
    ? r['files'].filter(
        (f): f is string => typeof f === 'string' && f.length > 0 && f.length < MAX_PATH
      )
    : []
  if ((kind === 'text' || kind === 'link') && (!text.trim() || text.length > MAX_TEXT)) return null
  if (kind === 'files' && !files.length) return null
  return {
    id: r['id'],
    kind,
    text: kind === 'text' || kind === 'link' ? text : '',
    files: kind === 'files' ? files.slice(0, MAX_FILES) : [],
    at,
    pinnedAt
  }
}

// history.json : { version: 1, items }. Fichier illisible : erreur (store.ts passe au .bak).
export function parseClipHistory(raw: unknown): ClipItem[] {
  const list = (raw as { items?: unknown } | null)?.items
  if (!Array.isArray(list)) throw new Error('historique illisible')
  const seen = new Set<string>()
  const items = list
    .map(parseItem)
    .filter((item): item is ClipItem => item !== null && !seen.has(item.id) && !!seen.add(item.id))
  return trimClips(items)
}

// Épinglés : MAX_PINS les plus récents ; historique : MAX_ITEMS dont MAX_IMAGES images. L'ordre
// de la liste (la copie la plus récente d'abord) est gardé.
export function trimClips(items: ClipItem[]): ClipItem[] {
  const pins = new Set(
    items
      .filter((i) => i.pinnedAt !== null)
      .sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0))
      .slice(0, MAX_PINS)
  )
  let count = 0
  let images = 0
  return items.filter((item) => {
    if (pins.has(item)) return true
    if (item.pinnedAt !== null) return false
    if (item.kind === 'image' && ++images > MAX_IMAGES) return false
    return ++count <= MAX_ITEMS
  })
}

// Nouvelle copie en tête ; déjà connue : elle remonte et garde son épingle.
export function addClip(items: ClipItem[], item: ClipItem): ClipItem[] {
  const known = items.find((i) => i.id === item.id)
  const added = { ...item, pinnedAt: known?.pinnedAt ?? null }
  return trimClips([added, ...items.filter((i) => i.id !== item.id)])
}

export function pinClip(items: ClipItem[], id: string, pinned: boolean, now: number): ClipItem[] {
  return trimClips(items.map((i) => (i.id === id ? { ...i, pinnedAt: pinned ? now : null } : i)))
}

// « Tout effacer » : les épinglés restent.
export const clearClips = (items: ClipItem[]): ClipItem[] =>
  items.filter((i) => i.pinnedAt !== null)

// Affichage : épinglés (le dernier épinglé d'abord), puis l'historique.
export function orderClips<T extends ClipItem>(items: T[]): T[] {
  const pinned = items
    .filter((i) => i.pinnedAt !== null)
    .sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0))
  return [...pinned, ...items.filter((i) => i.pinnedAt === null)]
}

// Recherche sans tenir compte des majuscules ni des accents, dans le texte et les chemins.
const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function matchClip(item: ClipItem, query: string, filter: ClipFilter): boolean {
  if (filter !== 'all' && item.kind !== filter) return false
  const q = fold(query.trim())
  return !q || fold(`${item.text}\n${item.files.join('\n')}`).includes(q)
}

// Épingles de l'ancien widget (data/clipboard-pins.json : { pins: string[] }, la plus récente
// d'abord) : reprises une fois, comme textes épinglés.
export function legacyPins(raw: unknown, idOf: (text: string) => string, now: number): ClipItem[] {
  const pins = (raw as { pins?: unknown } | null)?.pins
  if (!Array.isArray(pins)) return []
  const texts = pins.filter(
    (t): t is string => typeof t === 'string' && !!t.trim() && t.length <= MAX_TEXT
  )
  return trimClips(
    [...new Set(texts)].map((text, index) => ({
      id: idOf(text),
      kind: isLink(text) ? 'link' : 'text',
      text,
      files: [],
      at: now - index,
      pinnedAt: now - index
    }))
  )
}
