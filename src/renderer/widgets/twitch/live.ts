// Petits textes du widget Twitch.
import { contrast } from '../../lib/music/cover'
import { hexToRgb, hslToHex, toHsl } from '../../theme/accent'
const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 })

// 12345 → « 12 k », 1500 → « 1,5 k ».
export const viewers = (n: number): string => compact.format(n)

// Durée du live : « 45 min », « 2 h 05 ».
export function duration(since: number | null, now: number): string {
  if (since === null) return ''
  const minutes = Math.max(0, Math.floor((now - since) / 60_000))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

// Couleur d'un pseudo dans le chat : celle choisie sur Twitch, sinon une couleur par défaut tirée
// du pseudo (comme Twitch) ; éclaircie si elle se lit mal sur le verre sombre (contraste < 5,5).
const DEFAULT_COLORS = [
  '#ff0000',
  '#0000ff',
  '#008000',
  '#b22222',
  '#ff7f50',
  '#9acd32',
  '#ff4500',
  '#2e8b57',
  '#daa520',
  '#d2691e',
  '#5f9ea0',
  '#1e90ff',
  '#ff69b4',
  '#8a2be2',
  '#00ff7f'
]
const GLASS = '#090a0e'

export function nickColor(color: string, login: string): string {
  let hex = color
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    let hash = 0
    for (const c of login) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
    hex = DEFAULT_COLORS[hash % DEFAULT_COLORS.length]!
  }
  const [h, s, l] = toHsl(...hexToRgb(hex))
  for (let light = l; light < 1 && contrast(hex, GLASS) < 5.5; light += 0.05)
    hex = hslToHex(h, s, Math.min(1, light + 0.05))
  return hex.toLowerCase()
}

// Chaîne saisie (pseudo ou adresse twitch.tv/…) → pseudo en minuscules ; null si invalide.
// Même règle que parseChannels (src/main/twitch.ts), qui revérifie côté Photon.
export function chatChannel(raw: string): string | null {
  const login = raw
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/)?(?:www\.)?twitch\.tv\//, '')
    .replace(/[/?#].*$/, '')
  return /^[a-z0-9_]{1,25}$/.test(login) ? login : null
}
