// Widget « Sites en ligne » : adresses testées en fond à la cadence choisie (src/main/uptime.ts),
// code HTTP, latence, historique court ; notification quand un site tombe puis revient (option
// de chaque site, désactivée par défaut).
import PulseIcon from 'phosphor-svelte/lib/PulseIcon'
import type { WidgetManifest } from '../types'
import Uptime from './Uptime.svelte'

export type WatchedSite = { url: string; alert: boolean }
export type UptimeSettings = { sites: WatchedSite[]; every: number } // every : minutes (EVERY_MIN)

const manifest: WidgetManifest<UptimeSettings> = {
  name: 'Sites en ligne',
  category: 'dev',
  description: 'Vérifie que tes sites répondent, avec une alerte s’ils tombent.',
  icon: PulseIcon,
  size: { w: 3, h: 3, minW: 2, minH: 2 },
  defaults: { sites: [], every: 5 },
  component: Uptime
}

export default manifest
