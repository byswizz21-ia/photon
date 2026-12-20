// Pop-ups système dans l'Îlot (src/main/hud.ts) : événements lus par hud.cs, et ce qu'ils
// deviennent à l'écran. Logique pure, testée sans Windows.
import type { IslandActivity } from './island'

export const HUD_KINDS = {
  volume: 'Volume et son coupé',
  brightness: 'Luminosité (écran de portable)',
  device: 'Sortie audio changée',
  power: 'Chargeur branché ou débranché, batterie faible',
  locks: 'Verr. Maj et Verr. Num'
} as const
export type HudKind = keyof typeof HUD_KINDS
export type HudSettings = Record<HudKind, boolean>

export const defaultHud = (): HudSettings => ({
  volume: true,
  brightness: true,
  device: true,
  power: true,
  locks: true
})

export type HudEvent =
  | { type: 'volume'; level: number; muted: boolean }
  | { type: 'device'; name: string }
  | { type: 'brightness'; level: number }
  | { type: 'power'; ac: boolean; percent: number; battery: boolean }
  | { type: 'lock'; key: 'caps' | 'num'; on: boolean }

export type PowerState = Extract<HudEvent, { type: 'power' }>

const LOW = [20, 10] // seuils « batterie faible », franchis en descendant
const SHORT_MS = 1500 // volume, luminosité : l'îlot revient vite à son contenu
const LONG_MS = 3000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const level = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), 100) : null

const percentOf = (v: unknown): number => (typeof v === 'number' && v >= 0 ? (level(v) ?? -1) : -1)

// Réponse de l'outil (tableau JSON) → événements valides ; le reste est ignoré.
export function parseHudEvents(reply: string | null): HudEvent[] {
  let raw: unknown
  try {
    raw = JSON.parse(reply ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  return raw.flatMap((v): HudEvent[] => {
    if (!isObject(v)) return []
    if (v.type === 'volume' && level(v.level) !== null && typeof v.muted === 'boolean')
      return [{ type: 'volume', level: level(v.level)!, muted: v.muted }]
    if (v.type === 'brightness' && level(v.level) !== null)
      return [{ type: 'brightness', level: level(v.level)! }]
    if (v.type === 'device' && typeof v.name === 'string')
      return [{ type: 'device', name: v.name.slice(0, 120) }]
    if (v.type === 'power' && typeof v.ac === 'boolean' && typeof v.battery === 'boolean')
      // -1 : pourcentage inconnu (Windows renvoie 255)
      return [{ type: 'power', ac: v.ac, percent: percentOf(v.percent), battery: v.battery }]
    if (v.type === 'lock' && (v.key === 'caps' || v.key === 'num') && typeof v.on === 'boolean')
      return [{ type: 'lock', key: v.key, on: v.on }]
    return []
  })
}

const percentText = (n: number): string => `${n} %`

// Alimentation : rien au premier état (référence), puis chargeur branché / débranché, ou seuil
// de batterie faible franchi sur batterie. PC sans batterie : rien.
function powerActivity(next: PowerState, previous: PowerState | null): IslandActivity | null {
  if (!previous || !next.battery) return null
  const body = next.percent >= 0 ? percentText(next.percent) : undefined
  const progress = next.percent >= 0 ? next.percent / 100 : undefined
  const base = { id: 'hud-power', body, progress, durationMs: LONG_MS }
  if (next.ac !== previous.ac)
    return {
      ...base,
      kind: next.ac ? 'charging' : 'battery',
      title: next.ac ? 'En charge' : 'Sur batterie'
    }
  const crossed = LOW.find(
    (t) => !next.ac && previous.percent > t && next.percent >= 0 && next.percent <= t
  )
  return crossed === undefined ? null : { ...base, kind: 'battery-low', title: 'Batterie faible' }
}

// Événement → activité de l'îlot (même id par type : une rafale met à jour la même pilule).
export function hudActivity(
  event: HudEvent,
  settings: HudSettings,
  power: PowerState | null
): IslandActivity | null {
  switch (event.type) {
    case 'volume':
      if (!settings.volume) return null
      return {
        id: 'hud-volume',
        kind: event.muted ? 'mute' : 'volume',
        title: event.muted ? 'Son coupé' : 'Volume',
        body: percentText(event.level),
        progress: event.muted ? 0 : event.level / 100,
        durationMs: SHORT_MS
      }
    case 'brightness':
      if (!settings.brightness) return null
      return {
        id: 'hud-brightness',
        kind: 'brightness',
        title: 'Luminosité',
        body: percentText(event.level),
        progress: event.level / 100,
        durationMs: SHORT_MS
      }
    case 'device':
      if (!settings.device || !event.name) return null
      return {
        id: 'hud-device',
        kind: 'device',
        title: 'Sortie audio',
        body: event.name,
        durationMs: LONG_MS
      }
    case 'power':
      return settings.power ? powerActivity(event, power) : null
    case 'lock':
      if (!settings.locks) return null
      return {
        id: 'hud-lock',
        kind: event.key === 'caps' ? 'caps' : 'num',
        title: event.key === 'caps' ? 'Verr. Maj' : 'Verr. Num',
        body: event.on ? 'activé' : 'désactivé',
        durationMs: SHORT_MS
      }
  }
}
