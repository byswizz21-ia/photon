// Historique du presse-papiers (widget Presse-papiers) : textes, liens, images et fichiers copiés.
// Surveillé seulement si le profil actif a le widget : l'outil natif clipboard.cs attend un
// changement (numéro de version de Windows, aucun contenu lu tant que rien ne bouge).
// Jamais gardé : une copie marquée privée par un gestionnaire de mots de passe (KeePass, Bitwarden…).
// Sur le disque (%APPDATA%/Photon/clipboard) : history.json (store.ts) et une image <id>.png par
// image copiée. Réglage du widget « keep » à false : seuls les épinglés passent le redémarrage.
import { app, clipboard, ClipboardItem, nativeImage, shell, type WebContents } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  addClip,
  clearClips,
  isLink,
  legacyPins,
  MAX_FILES,
  MAX_TEXT,
  parseClipHistory,
  pinClip,
  type ClipItem,
  type ClipKind,
  type ClipView
} from '../shared/clipboard'
import { data } from './data'
import { nativeTool } from './native'
import { sharedLoad } from './shared'
import { readJson, writeJson } from './store'

const MAX_IMAGE_BYTES = 15 * 1024 * 1024 // PNG plus lourd (capture 8K…) : pas gardé
const THUMB = { width: 240, height: 120 }
const RETRY_MS = 5_000 // outil natif indisponible : nouvel essai

const tool = nativeTool('ClipboardWatch')
const dir = (): string => join(app.getPath('userData'), 'clipboard')
const historyFile = (): string => join(dir(), 'history.json')
const imageFile = (id: string): string => join(dir(), `${id}.png`)
const idOf = (kind: ClipKind, content: string | Buffer): string =>
  createHash('sha1').update(kind).update('\0').update(content).digest('hex').slice(0, 16)
const textId = (text: string): string => idOf(isLink(text) ? 'link' : 'text', text)

let items: ClipItem[] = []
let rev = 1 // change à chaque modification : le widget ne recharge la liste que si elle a bougé
let keep = true
let loading: Promise<void> | null = null
let generation = 0 // boucle de surveillance en cours (0 : aucune)
const thumbs = new Map<string, Promise<string>>()

const parseFile = (raw: unknown): ClipItem[] => parseClipHistory(raw)

// Premier usage : history.json, sinon (première version qui l'a) les épingles de l'ancien widget.
function load(): Promise<void> {
  loading ??= (async () => {
    const stored = await readJson<ClipItem[] | null>(historyFile(), parseFile, () => null)
    items = stored ?? legacyPins(await sharedLoad('clipboard-pins'), textId, Date.now())
    if (!stored) await save()
    await purge()
  })()
  return loading
}

// Formats Windows posés par les gestionnaires de mots de passe : « ne pas surveiller » et
// « ne pas garder dans l'historique » (présent = copie privée). Outil presse-papier du compagnon.
const PRIVATE = ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory']
const raw = (format: string): string => `electron application/osclipboard;format="${format}"`

export async function isPrivate(): Promise<boolean> {
  const found = await Promise.all(PRIVATE.map((format) => clipboard.has(raw(format))))
  return found.some(Boolean)
}

async function save(): Promise<void> {
  rev++
  const kept = keep ? items : clearClips(items)
  const file = { version: 1, items: kept }
  await writeJson(historyFile(), file, (raw) => ({ version: 1, items: parseFile(raw) })).catch(
    (error: unknown) => console.warn('[photon] presse-papiers non enregistré :', error)
  )
}

// Images qui ne sont plus dans la liste (effacées, poussées dehors, orphelines d'un plantage).
async function purge(): Promise<void> {
  const wanted = new Set(items.filter((i) => i.kind === 'image').map((i) => `${i.id}.png`))
  const names = await readdir(dir()).catch(() => [] as string[])
  for (const name of names) {
    if (name.endsWith('.png') && !wanted.has(name)) await unlink(join(dir(), name)).catch(() => {})
  }
  for (const id of thumbs.keys()) if (!wanted.has(`${id}.png`)) thumbs.delete(id)
}

async function update(next: ClipItem[]): Promise<void> {
  items = next
  await save()
  await purge()
}

// Image du presse-papiers en PNG (Chromium la convertit), null si absente ou trop lourde.
async function readPng(): Promise<Buffer | null> {
  const found = (await clipboard.read()).find((item) => item.types.includes('image/png'))
  const blob = found && ((await found.getType('image/png')) as Blob)
  if (!blob || blob.size === 0 || blob.size > MAX_IMAGE_BYTES) return null
  return Buffer.from(await blob.arrayBuffer())
}

let onImage: () => void = () => undefined
// Image copiée (capture d'écran) : le compagnon prend la pose.
export const onClipImage = (listener: () => void): void => void (onImage = listener)

// Contenu de la version `seq` : fichiers, sinon texte, sinon image. `first` : copie présente au
// lancement de la surveillance, déjà connue = laissée à sa place.
async function capture(seq: string, files: string[], first: boolean): Promise<void> {
  const base = { at: Date.now(), pinnedAt: null }
  let item: ClipItem | null = null
  let png: Buffer | null = null
  if (files.length) {
    const list = files.slice(0, MAX_FILES)
    item = { ...base, id: idOf('files', list.join('\n')), kind: 'files', text: '', files: list }
  } else {
    const text = await clipboard.readText()
    if (text.trim()) {
      if (text.length > MAX_TEXT) return
      const kind = isLink(text) ? 'link' : 'text'
      item = { ...base, id: idOf(kind, text), kind, text, files: [] }
    } else if ((png = await readPng())) {
      item = { ...base, id: idOf('image', png), kind: 'image', text: '', files: [] }
    }
  }
  if (!item) return
  // Contenu remplacé pendant la lecture (peut-être par une copie privée) : rien n'est gardé, la
  // prochaine attente lira la nouvelle version.
  if ((await tool.send('seq')) !== seq) return
  await load()
  if (first && items.some((i) => i.id === item.id)) return
  if (png && !existsSync(imageFile(item.id))) {
    await mkdir(dir(), { recursive: true })
    await writeFile(imageFile(item.id), png)
  }
  if (item.kind === 'image' && !first) onImage()
  await update(addClip(items, item))
}

async function watch(run: number): Promise<void> {
  let last = '0'
  let first = true
  while (generation === run) {
    const reply = await tool.send(`wait ${last}`, 9_500)
    if (generation !== run) return
    if (reply === null || !/^\d+(\t|$)/.test(reply)) {
      if (reply) console.warn('[photon] presse-papiers :', reply)
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
      continue
    }
    const [seq = '0', hidden, ...files] = reply.split('\t')
    if (seq === last) continue // 8 s sans changement
    last = seq
    if (hidden === '0') {
      await capture(seq, files, first).catch((error: unknown) =>
        console.warn('[photon] presse-papiers illisible :', error)
      )
    }
    first = false
  }
}

// Démarrage et chaque changement de profil : surveille seulement si un widget l'affiche.
export function syncClipboard(): void {
  const widgets = data.profile.widgets.filter((widget) => widget.type === 'clipboard')
  if (!widgets.length) {
    generation = 0
    return
  }
  const nextKeep = !widgets.some((widget) => widget.settings['keep'] === false)
  if (nextKeep !== keep) {
    keep = nextKeep
    void load().then(save)
  }
  if (!generation) void watch((generation = Date.now()))
}

// « Ne pas garder après redémarrage » : les images de la session partent avec Photon.
app.on('will-quit', () => {
  if (keep) return
  for (const item of items) {
    if (item.kind === 'image' && item.pinnedAt === null) rmSync(imageFile(item.id), { force: true })
  }
})

function thumb(id: string): Promise<string> {
  let image = thumbs.get(id)
  if (!image) {
    image = nativeImage
      .createThumbnailFromPath(imageFile(id), THUMB)
      .then((picture) => picture.toDataURL())
      .catch(() => '')
    thumbs.set(id, image)
  }
  return image
}

// Liste pour le widget ; null si rien n'a changé depuis `known`.
export async function clipboardHistory(known: unknown): Promise<{
  rev: number
  items: ClipView[]
} | null> {
  await load()
  if (known === rev) return null
  const at = rev
  const views = await Promise.all(
    items.map(async (item) => ({
      ...item,
      thumb: item.kind === 'image' ? (await thumb(item.id)) || null : null
    }))
  )
  return { rev: at, items: views }
}

const find = (id: unknown): ClipItem | undefined =>
  typeof id === 'string' ? items.find((item) => item.id === id) : undefined
const existing = (files: string[]): string[] => files.filter((file) => existsSync(file))

// Recopie : texte, image (PNG) ou fichiers (comme une copie dans l'Explorateur). La copie revient
// par la surveillance et remonte en tête.
export async function clipboardCopy(id: unknown): Promise<boolean> {
  const item = find(id)
  if (!item) return false
  try {
    if (item.kind === 'text' || item.kind === 'link') {
      await clipboard.writeText(item.text)
      return true
    }
    if (item.kind === 'image') {
      const png = new Blob([new Uint8Array(await readFile(imageFile(item.id)))], {
        type: 'image/png'
      })
      await clipboard.write([new ClipboardItem({ 'image/png': png })])
      return true
    }
    const files = existing(item.files)
    return files.length > 0 && (await tool.send(`files ${files.join('\t')}`)) === 'ok'
  } catch {
    return false
  }
}

export async function clipboardPin(id: unknown, pinned: unknown): Promise<void> {
  if (find(id) && typeof pinned === 'boolean') {
    await update(pinClip(items, id as string, pinned, Date.now()))
  }
}

export async function clipboardClear(): Promise<void> {
  await load()
  await update(clearClips(items))
}

// Lien copié : ouvert dans le navigateur (http ou https seulement). false : pas un lien connu.
export async function clipboardOpen(id: unknown): Promise<boolean> {
  const item = find(id)
  if (item?.kind !== 'link' || !isLink(item.text)) return false
  return shell.openExternal(new URL(item.text.trim()).href).then(
    () => true,
    () => false
  )
}

// Glisser une image ou des fichiers copiés vers une autre app (pendant le dragstart du widget).
export async function clipboardDrag(sender: WebContents, id: unknown): Promise<void> {
  const item = find(id)
  if (!item || item.kind === 'text' || item.kind === 'link') return
  const files = item.kind === 'image' ? [imageFile(item.id)] : existing(item.files)
  const [file] = files
  if (!file) return
  const icon =
    item.kind === 'image'
      ? nativeImage.createFromPath(file).resize({ width: 96 })
      : await app.getFileIcon(file, { size: 'large' }).catch(() => nativeImage.createEmpty())
  sender.startDrag({ file, files, icon })
}
