// Notifications Windows dans Photon (widget Notifications). Windows refuse son API de lecture
// (UserNotificationListener) aux apps sans identité de package : E_ACCESSDENIED, testé. On lit
// donc la base du centre de notifications, %LOCALAPPDATA%\Microsoft\Windows\Notifications\
// wpndatabase.db, en LECTURE SEULE (SQLite en WAL : un lecteur ne bloque jamais Windows), à
// chaque changement du fichier (un stat léger, voir stampOf). Contenu gardé en mémoire seulement,
// rien sur le disque, rien sur le réseau. Coupé par défaut ; rien ne tourne quand c'est coupé.
import { nativeImage } from 'electron'
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isAumid } from '../shared/model'
import {
  fallbackName,
  isOwnApp,
  parseToast,
  type WinApp,
  type WinNotification,
  type WinNotifyState
} from '../shared/winnotify'
import { data } from './data'
import { notify } from './notify'
import source from './winnotify.cs?raw'
import { nativeTool } from './native'
import { hideWindow } from './window'

const MAX_ITEMS = 200
const CHECK_MS = 1_500 // relais Photon caché : vérification de la base
const MAX_RELAY = 3 // cartes de Photon par lecture, au plus (rafale d'un client mail…)
const WIDGET = 'winnotify'

const tool = nativeTool(source, 'Photon.WinNotify')
const folder = (): string =>
  join(process.env['LOCALAPPDATA'] ?? '', 'Microsoft', 'Windows', 'Notifications')

interface Row {
  item: WinNotification
  tag: string
  group: string
}

let active = false
let timer: NodeJS.Timeout | undefined
let stamp = '' // taille et date de la base à la dernière lecture
let rows: Row[] = []
let status: WinNotifyState['status'] = 'off'
let version = 0
let lastId = -1 // plus grand identifiant déjà vu : au-delà, notification nouvelle (relais)
const dismissed = new Set<number>() // effacées dans Photon (pas dans Windows)
const apps = new Map<string, Promise<WinApp>>() // nom et icône, lus une fois par app
const images = new Map<string, string | null>() // image locale d'une notification → data: URL

// FILETIME (centièmes de µs depuis 1601) → ms depuis 1970, calculé par SQLite (entier 64 bits).
const QUERY = `SELECT n.Id AS id, n.Tag AS tag, n.[Group] AS grp, h.PrimaryId AS app,
  n.ArrivalTime / 10000 - 11644473600000 AS time, n.ExpiryTime / 10000 - 11644473600000 AS expiry,
  CAST(n.Payload AS TEXT) AS xml
FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
WHERE n.Type = 'toast' AND n.PayloadType = 'Xml' ORDER BY n.ArrivalTime DESC LIMIT ${MAX_ITEMS}`

const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const safeArg = (v: string): boolean => !/[\t\r\n]/.test(v) // une commande par ligne

// Image d'une notification (avatar Discord, favicon du navigateur…) : fichier local seulement.
// Jamais de chemin réseau (\\serveur) : Windows y enverrait l'identité de l'utilisateur.
function imageOf(src: string | null): string | null {
  if (!src) return null
  let path = src
  try {
    if (src.startsWith('file:///')) path = decodeURIComponent(src.slice(8)).replace(/\//g, '\\')
  } catch {
    return null // %xx invalide
  }
  if (!/^[a-z]:\\/i.test(path)) return null
  if (!images.has(path)) {
    if (images.size > 300) images.clear()
    const image = nativeImage.createFromPath(path)
    images.set(path, image.isEmpty() ? null : image.resize({ width: 64 }).toDataURL())
  }
  return images.get(path) ?? null
}

function read(): Row[] {
  const db = new DatabaseSync(join(folder(), 'wpndatabase.db'), { readOnly: true })
  try {
    const now = Date.now()
    return db
      .prepare(QUERY)
      .all()
      .flatMap((raw): Row[] => {
        const app = text(raw['app'])
        const expiry = Number(raw['expiry'])
        if (!app || (expiry > 0 && expiry < now)) return []
        const toast = parseToast(text(raw['xml']))
        if (!toast.title && !toast.body) return []
        const tag = text(raw['tag'])
        const group = text(raw['grp'])
        const item: WinNotification = {
          id: Number(raw['id']),
          app,
          title: toast.title.slice(0, 300),
          body: toast.body.slice(0, 2000),
          attribution: toast.attribution.slice(0, 200),
          time: Number(raw['time']),
          image: imageOf(toast.image),
          removable: tag !== '' && isAumid(app) && safeArg(tag) && safeArg(group)
        }
        return [{ item, tag, group }]
      })
  } finally {
    db.close()
  }
}

function appInfo(id: string): Promise<WinApp> {
  let info = apps.get(id)
  if (!info) {
    info = (async (): Promise<WinApp> => {
      const reply = isAumid(id) ? await tool.send(`app ${id}`) : null
      const [name, size, pixels] = reply?.startsWith('error') ? [] : (reply ?? '').split('\t')
      const width = Number(size)
      const icon =
        width > 0 && pixels
          ? nativeImage
              .createFromBitmap(Buffer.from(pixels, 'base64'), { width, height: width })
              .toDataURL()
          : null
      return { id, name: name && name !== 'none' ? name : fallbackName(id), icon }
    })()
    apps.set(id, info)
  }
  return info
}

function relay(fresh: Row[]): void {
  const { relay: chosen } = data.settings.windowsNotifications
  const wanted = fresh.filter(({ item }) => chosen.includes(item.app) && !isOwnApp(item.app))
  for (const { item } of wanted.slice(0, MAX_RELAY)) {
    void appInfo(item.app).then((app) =>
      notify(
        'windows',
        {
          title: item.title ? `${app.name} · ${item.title}` : app.name,
          body: item.body,
          image: item.image ?? app.icon ?? undefined,
          silent: true, // Windows a déjà sonné
          photonOnly: true
        },
        () => void openApp(item.app)
      )
    )
  }
}

function refresh(): void {
  try {
    rows = read()
    status = 'ok'
  } catch (error) {
    // Base occupée un instant (SQLITE_BUSY) : la prochaine écriture relance une lecture.
    if (status !== 'unavailable')
      console.warn(`[photon] notifications illisibles : ${String(error)}`)
    if (status !== 'ok') status = 'unavailable'
    stamp = '' // relue au prochain tour
    return
  }
  const ids = new Set(rows.map((r) => r.item.id))
  for (const id of dismissed) if (!ids.has(id)) dismissed.delete(id) // disparue de Windows
  const newest = Math.max(lastId, 0, ...ids) // base vide : 0, la suivante sera nouvelle
  if (lastId >= 0) relay(rows.filter((r) => r.item.id > lastId).reverse()) // plus ancienne d'abord
  lastId = newest
  version++
}

// Empreinte de la base : fs.stat ouvre le fichier, il voit donc chaque écriture tout de suite.
// fs.watch ne convient pas : NTFS met à jour en différé l'entrée d'un fichier gardé ouvert
// (testé : aucun événement en 25 s après une notification).
function stampOf(): string {
  try {
    return ['wpndatabase.db', 'wpndatabase.db-wal']
      .map((name) => statSync(join(folder(), name)))
      .map((s) => `${s.size}:${s.mtimeMs}`)
      .join('|')
  } catch {
    return ''
  }
}

// Relit la base seulement si elle a changé : un stat, quelques µs, sinon rien.
function check(): void {
  const next = stampOf()
  if (next === stamp && status !== 'unavailable') return
  stamp = next
  refresh()
}

function stop(): void {
  clearInterval(timer)
  timer = undefined
  active = false
  stamp = ''
  rows = []
  dismissed.clear()
  lastId = -1
  status = 'off'
  version++
}

// Démarrage, réglages et changement de profil : actif seulement si c'est activé et que le
// widget est dans le profil ou qu'une app est relayée. Le widget relit à sa demande (fenêtre
// visible) ; Photon caché, seul le relais vérifie la base, toutes les 1,5 s.
export function syncWinNotify(): void {
  const { enabled, relay: chosen } = data.settings.windowsNotifications
  const wanted =
    enabled && (chosen.length > 0 || data.profile.widgets.some((w) => w.type === WIDGET))
  if (!wanted) {
    if (active) stop()
    return
  }
  if (!active) {
    active = true
    check() // première lecture : sert de référence, rien n'est relayé
  }
  if (chosen.length && !timer) timer = setInterval(check, CHECK_MS)
  else if (!chosen.length && timer) {
    clearInterval(timer)
    timer = undefined
  }
}

// État pour le widget ; null si la liste n'a pas bougé depuis `known` (sa dernière version).
export async function winNotifications(known: unknown): Promise<WinNotifyState | null> {
  if (active) check()
  if (known === version) return null
  const items = rows.map((r) => r.item).filter((item) => !dismissed.has(item.id))
  const used = [...new Set(items.map((item) => item.app))]
  return { status, version, items, apps: await Promise.all(used.map(appInfo)) }
}

// Efface de la liste de Photon ; `alsoWindows` : aussi du centre de notifications de Windows.
export async function winNotifyDismiss(ids: unknown, alsoWindows: unknown): Promise<void> {
  if (!Array.isArray(ids)) return
  const found = rows.filter((r) => ids.includes(r.item.id))
  for (const { item, tag, group } of found) {
    dismissed.add(item.id)
    if (alsoWindows === true && item.removable) {
      const reply = await tool.send(`remove ${tag}\t${group}\t${item.app}`)
      if (reply !== 'ok') console.warn(`[photon] notification non retirée : ${reply ?? 'outil'}`)
    }
  }
  version++
}

function openApp(app: string): boolean {
  if (!isAumid(app)) return false
  spawn('explorer.exe', [`shell:AppsFolder\\${app}`], { detached: true, windowsHide: true })
    .on('error', (error) => console.warn(`[photon] app introuvable (${error.message})`))
    .unref()
  return true
}

// Clic sur une notification : ouvre son app (identifiant venu de la dernière lecture seulement).
export function winNotifyOpen(id: unknown): boolean {
  const row = rows.find((r) => r.item.id === id)
  if (!row || !openApp(row.item.app)) return false
  hideWindow('app d’une notification ouverte')
  return true
}
