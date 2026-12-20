// Étagère : fichiers posés de côté (déposés depuis l'Explorateur ou reçus du téléphone), à
// ressortir par glisser vers une autre app. On garde la référence (chemin), jamais une copie.
// La liste vit ici, côté Windows : le partage vers le téléphone ne sert qu'elle (phone/server.ts).
import { app, nativeImage, shell, type NativeImage, type WebContents } from 'electron'
import { randomBytes } from 'node:crypto'
import { statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { ShelfFile } from '../shared/api'
import { readJson, writeJson } from './store'
import { fileIcon, launch } from './system'

export interface ShelfEntry {
  id: string
  path: string
  name: string
  size: number // octets, à la dernière lecture
  added: number // ms
}

const MAX_ENTRIES = 100
const MAX_ADD = 50 // fichiers par dépôt

const file = (): string => join(app.getPath('userData'), 'data', 'shelf.json')
// Disques locaux seulement : un chemin réseau (\\serveur\…) bloquerait la lecture.
const isLocal = (path: unknown): path is string =>
  typeof path === 'string' && isAbsolute(path) && !path.startsWith('\\\\')
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

// Fichier modifié à la main : entrées invalides et doublons ignorés.
export function parseShelf(raw: unknown): ShelfEntry[] {
  if (!Array.isArray(raw)) throw new Error('étagère illisible')
  const entries: ShelfEntry[] = []
  for (const v of raw as Partial<ShelfEntry>[]) {
    if (typeof v !== 'object' || v === null || typeof v.id !== 'string' || !isLocal(v.path)) {
      continue
    }
    if (entries.some((e) => e.id === v.id || same(e.path, v.path as string))) continue
    entries.push({
      id: v.id,
      path: v.path,
      name: typeof v.name === 'string' && v.name ? v.name : basename(v.path),
      size: typeof v.size === 'number' && v.size >= 0 ? v.size : 0,
      added: typeof v.added === 'number' ? v.added : 0
    })
  }
  return entries.slice(0, MAX_ENTRIES)
}

let entries: ShelfEntry[] | null = null
const load = async (): Promise<ShelfEntry[]> =>
  (entries ??= await readJson(file(), parseShelf, () => []))
const persist = (list: ShelfEntry[]): Promise<void> => writeJson(file(), list, parseShelf)

// Fichier encore là ? (taille à jour au passage)
async function present(entry: ShelfEntry): Promise<boolean> {
  const info = await stat(entry.path).catch(() => null)
  if (!info?.isFile()) return false
  entry.size = info.size
  return true
}

const icons = new Map<string, Promise<string | null>>()
const dragIcons = new Map<string, NativeImage>() // pour le glisser, qui ne peut pas attendre
function iconOf(path: string): Promise<string | null> {
  let icon = icons.get(path)
  if (!icon) {
    icon = fileIcon(path).then(
      (url) => {
        if (url) dragIcons.set(path, nativeImage.createFromDataURL(url).resize({ width: 32 }))
        return url
      },
      () => null
    )
    icons.set(path, icon)
    if (icons.size > MAX_ENTRIES * 2) {
      const old = icons.keys().next().value as string
      icons.delete(old)
      dragIcons.delete(old)
    }
  }
  return icon
}

export async function shelf(): Promise<ShelfFile[]> {
  return Promise.all(
    (await load()).map(async (entry) => {
      const here = await present(entry)
      return {
        id: entry.id,
        name: entry.name,
        path: entry.path,
        size: entry.size,
        missing: !here,
        icon: here ? await iconOf(entry.path) : null
      }
    })
  )
}

// Ajoute en tête les fichiers existants ; renvoie le nombre de nouveaux.
export async function shelfAdd(raw: unknown): Promise<number> {
  if (!Array.isArray(raw)) return 0
  const list = await load()
  const fresh: ShelfEntry[] = []
  for (const path of raw.slice(0, MAX_ADD)) {
    if (!isLocal(path) || [...fresh, ...list].some((e) => same(e.path, path))) continue
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) continue // dossiers refusés : rien à télécharger ni à glisser d'un bloc
    const id = randomBytes(8).toString('hex')
    fresh.push({ id, path, name: basename(path), size: info.size, added: Date.now() })
  }
  if (fresh.length) {
    entries = [...fresh, ...list].slice(0, MAX_ENTRIES)
    await persist(entries)
  }
  return fresh.length
}

export async function shelfRemove(ids: unknown): Promise<void> {
  if (!Array.isArray(ids)) return
  const list = await load()
  const kept = list.filter((e) => !ids.includes(e.id))
  if (kept.length === list.length) return
  entries = kept
  await persist(kept)
}

const find = async (id: unknown): Promise<ShelfEntry | undefined> =>
  (await load()).find((e) => e.id === id)

export async function shelfOpen(id: unknown): Promise<boolean> {
  const entry = await find(id)
  return entry ? launch(entry.path) : false
}

export async function shelfShow(id: unknown): Promise<void> {
  const entry = await find(id)
  if (entry) shell.showItemInFolder(entry.path)
}

// Glisser vers une autre app, pendant le dragstart de l'interface : tous les fichiers choisis
// encore présents, en un seul glisser. Synchrone : le bouton de la souris est encore enfoncé.
export function shelfDrag(sender: WebContents, ids: unknown): void {
  if (!Array.isArray(ids) || !entries) return
  const paths = entries
    .filter((e) => ids.includes(e.id) && statSync(e.path, { throwIfNoEntry: false })?.isFile())
    .map((e) => e.path)
  const first = paths[0]
  if (!first) return
  sender.startDrag({
    file: first,
    files: paths,
    icon: dragIcons.get(first) ?? nativeImage.createEmpty()
  })
}

// Pour le serveur du téléphone : seulement les fichiers de l'étagère encore présents.
export async function shelfFiles(): Promise<ShelfEntry[]> {
  const here: ShelfEntry[] = []
  for (const entry of await load()) if (await present(entry)) here.push(entry)
  return here
}
