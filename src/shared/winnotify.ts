// Notifications Windows vues dans Photon (widget Notifications, src/main/winnotify.ts) : types
// échangés avec l'interface, lecture du XML des toasts et regroupement par app. Logique pure.

export interface WinNotification {
  id: number // identifiant de Windows (unique, croissant)
  app: string // AUMID de l'app qui l'a envoyée
  title: string
  body: string
  attribution: string // ligne discrète (ex. site web d'une notification du navigateur)
  time: number // ms, arrivée
  image: string | null // data: URL (avatar, favicon…), sinon icône de l'app
  removable: boolean // peut être retirée aussi du centre de notifications de Windows
}

export interface WinApp {
  id: string // AUMID
  name: string
  icon: string | null // data: URL
}

// off : réglage coupé ; unavailable : base de Windows illisible (autre version de Windows…).
export type WinNotifyStatus = 'off' | 'ok' | 'unavailable'

export interface WinNotifyState {
  status: WinNotifyStatus
  version: number // change à chaque nouvelle liste : le widget ne redemande que si elle a bougé
  items: WinNotification[] // la plus récente d'abord
  apps: WinApp[]
}

export interface ParsedToast {
  title: string
  body: string
  attribution: string
  image: string | null // src brut de l'image (logo ou première image), à valider avant usage
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole
    const n =
      code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
  })
}

function attribute(tag: string, name: string): string | null {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return found ? decode(found[1] ?? found[2] ?? '') : null
}

const clean = (text: string): string =>
  decode(text.replace(/<[^>]*>/g, ''))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()

// Toast au format XML de Windows (ToastGeneric ou anciens modèles ToastText0x) : première ligne
// = titre, les suivantes = texte ; placement="attribution" à part. Premier <binding> seulement
// (les autres sont d'anciens doublons pour d'autres tailles).
export function parseToast(xml: string): ParsedToast {
  const binding = /<binding\b[^>]*>([\s\S]*?)<\/binding>/i.exec(xml)?.[1] ?? ''
  const lines: string[] = []
  let attribution = ''
  for (const [, open = '', inner = ''] of binding.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const text = clean(inner)
    if (!text) continue
    if (attribute(open, 'placement') === 'attribution') attribution ||= text
    else lines.push(text)
  }
  const images = [...binding.matchAll(/<image\b[^>]*>/gi)].map(([tag]) => ({
    src: attribute(tag, 'src'),
    placement: attribute(tag, 'placement')
  }))
  const logo = images.find((i) => i.placement === 'appLogoOverride') ?? images[0]
  return {
    title: lines[0] ?? '',
    body: lines.slice(1).join('\n'),
    attribution,
    image: logo?.src || null
  }
}

// Nom de secours quand Windows ne connaît pas l'app : « com.squirrel.Discord.Discord » →
// « Discord », « Microsoft.WindowsStore_8wekyb3d8bbwe!App » → « WindowsStore ».
export function fallbackName(aumid: string): string {
  const base = aumid
    .split('!')[0]!
    .replace(/_[a-z0-9]{13}$/i, '')
    .replace(/\.exe$/i, '')
  const parts = base.split(/[.\\/]/).filter((p) => p && !/^\d+$/.test(p) && !/^\{.*\}$/.test(p))
  return parts.at(-1) || aumid
}

// Notifications de Photon lui-même (installé, ou lancé en développement) : jamais relayées.
export const isOwnApp = (aumid: string): boolean =>
  /photon/i.test(aumid) || aumid === 'electron.app.Electron'

export interface AppGroup {
  app: string
  items: WinNotification[] // la plus récente d'abord
}

// Une carte par app, l'app la plus récente en haut ; apps masquées retirées.
export function groupByApp(
  items: readonly WinNotification[],
  hidden: readonly string[] = []
): AppGroup[] {
  const groups = new Map<string, WinNotification[]>()
  for (const item of [...items].sort((a, b) => b.time - a.time)) {
    if (hidden.includes(item.app)) continue
    const list = groups.get(item.app)
    if (list) list.push(item)
    else groups.set(item.app, [item])
  }
  return [...groups].map(([app, list]) => ({ app, items: list }))
}

// « à l'instant », « il y a 5 min », « il y a 3 h », « hier », sinon « il y a 4 j ».
export function relativeTime(ms: number, now: number): string {
  const minutes = Math.floor((now - ms) / 60_000)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `il y a ${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'hier' : `il y a ${days} j`
}
