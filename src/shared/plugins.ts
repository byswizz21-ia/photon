// Widgets externes (plugins) : ce que Photon accepte d'un dossier plugins/<id>/ et des messages
// envoyés par l'iframe du plugin. Tout ce qui vient d'un plugin est non fiable : validé ici.

export const PLUGIN_SCHEME = 'photon-plugin'
export const PLUGIN_ENTRY = 'index.html'
export const PLUGIN_TYPE = 'plugin' // type de widget qui affiche un plugin (widgets/plugin/)
export const MAX_PLUGIN_DATA = 32_000 // caractères JSON des réglages d'un plugin

// Nom du dossier = id du plugin = hôte de photon-plugin://<id>/ (Chromium met l'hôte en
// minuscules : majuscules refusées pour que l'adresse retombe toujours sur le dossier).
export const isPluginId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v)

export interface PluginInfo {
  id: string
  name: string
  description: string
  version: string
  size: { w: number; h: number } // en cases de la grille (12 colonnes)
}

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null

const cells = (v: unknown, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : fallback

// manifest.json : { name, description?, version, size?: { w, h } }. null si inutilisable.
export function parsePluginManifest(id: string, raw: unknown): PluginInfo | null {
  if (!isPluginId(id) || typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const v = raw as Record<string, unknown>
  const name = text(v.name, 40)
  const version = typeof v.version === 'string' && /^\d{1,5}(\.\d{1,5}){0,3}$/.test(v.version)
  if (!name || !version) return null
  const size =
    typeof v.size === 'object' && v.size !== null ? (v.size as Record<string, unknown>) : {}
  return {
    id,
    name,
    description: text(v.description, 200) ?? '',
    version: v.version as string,
    size: { w: cells(size.w, 12, 3), h: cells(size.h, 12, 2) }
  }
}

// Réglages d'un plugin : JSON simple (objet), borné. null si refusé.
export function pluginData(v: unknown): Record<string, unknown> | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  try {
    const json = JSON.stringify(v)
    return json.length <= MAX_PLUGIN_DATA ? (JSON.parse(json) as Record<string, unknown>) : null
  } catch {
    return null // cycle, BigInt…
  }
}

// Mini-API du plugin (postMessage), du plugin vers Photon.
export type PluginRequest =
  | { type: 'photon:ready' } // le plugin écoute : Photon répond par photon:init
  | { type: 'photon:save'; data: Record<string, unknown> } // remplace ses réglages

export function parsePluginMessage(v: unknown): PluginRequest | null {
  if (typeof v !== 'object' || v === null) return null
  const m = v as Record<string, unknown>
  if (m.type === 'photon:ready') return { type: 'photon:ready' }
  if (m.type === 'photon:save') {
    const data = pluginData(m.data)
    return data ? { type: 'photon:save', data } : null
  }
  return null
}

// De Photon vers le plugin.
export interface PluginTheme {
  accent: string
  onAccent: string
  text: string
  muted: string
  radius: number // px
  font: string
}

export type PluginEvent =
  | {
      type: 'photon:init'
      data: Record<string, unknown>
      theme: PluginTheme
      size: { width: number; height: number }
    }
  | { type: 'photon:data'; data: Record<string, unknown> }
  | { type: 'photon:theme'; theme: PluginTheme }
  | { type: 'photon:size'; size: { width: number; height: number } }
