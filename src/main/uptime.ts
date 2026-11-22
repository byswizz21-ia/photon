// Sites en ligne : chaque adresse du widget est testée en fond (Photon caché compris) à la cadence
// choisie : code HTTP et latence. Une panne confirmée puis le retour déclenchent une notification
// si le site l'a demandée (source « Sites en ligne » de Réglages › Notifications).
import { net } from 'electron'
import type { SiteCheck, SiteStatus } from '../shared/api'
import {
  EVERY_MIN,
  freshState,
  MAX_SITES,
  nextState,
  siteName,
  siteUrl,
  type SiteAlert,
  type SiteState
} from '../shared/uptime'
import { backgroundFeed } from './feeds'
import { notify } from './notify'
import { USER_AGENT } from './web'

const TIMEOUT_MS = 10_000
const HISTORY = 30
const MAX_KNOWN = 100 // adresses suivies en mémoire, les plus anciennes partent

interface Known {
  state: SiteState
  history: SiteCheck[]
}
const known = new Map<string, Known>()

interface Watch {
  every: number // minutes
  sites: [url: string, alert: boolean][]
}

// Réglages du widget → clé stable ; null : aucun site valide.
export function watchKey(settings: Record<string, unknown>): string | null {
  const every = EVERY_MIN.includes(settings['every'] as number) ? (settings['every'] as number) : 5
  const raw = Array.isArray(settings['sites']) ? (settings['sites'] as unknown[]) : []
  const sites = new Map<string, boolean>()
  for (const item of raw.slice(0, MAX_SITES)) {
    const site = typeof item === 'object' && item ? (item as Record<string, unknown>) : {}
    const url = siteUrl(site['url'])
    if (url && !sites.has(url)) sites.set(url, site['alert'] === true)
  }
  if (!sites.size) return null
  const watch: Watch = { every, sites: [...sites] }
  return JSON.stringify(watch)
}

const minutes = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

export function alertText(
  url: string,
  alert: SiteAlert,
  check: SiteCheck
): { title: string; body: string } {
  const name = siteName(url)
  if (alert.kind === 'up')
    return { title: `${name} est revenu`, body: `En panne pendant ${minutes(alert.downFor)}` }
  return {
    title: `${name} ne répond plus`,
    body: check.status === null ? 'Aucune réponse' : `Code ${check.status}`
  }
}

// Un test : GET (certains serveurs refusent HEAD), corps abandonné dès les en-têtes reçus.
async function check(url: string): Promise<SiteCheck> {
  const start = performance.now()
  try {
    const response = await net.fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    const ms = Math.round(performance.now() - start)
    void response.body?.cancel().catch(() => undefined)
    return { at: Date.now(), up: response.status < 400, status: response.status, ms }
  } catch {
    return { at: Date.now(), up: false, status: null, ms: null }
  }
}

async function load(key: string): Promise<SiteStatus[]> {
  const watch = JSON.parse(key) as Watch
  return Promise.all(
    watch.sites.map(async ([url, alerts]) => {
      const last = await check(url)
      const site = known.get(url) ?? { state: freshState(last.at), history: [] }
      known.delete(url) // remis à la fin : le plus récent
      known.set(url, site)
      if (known.size > MAX_KNOWN) known.delete(known.keys().next().value as string)
      const { state, alert } = nextState(site.state, last.up, last.at)
      site.state = state
      site.history = [...site.history, last].slice(-HISTORY)
      // ponytail: même adresse dans deux widgets = alerte selon celui testé en premier.
      if (alert && alerts) notify('sites', alertText(url, alert, last))
      return { url, last, history: site.history, since: state.since }
    })
  )
}

const feed = backgroundFeed<SiteStatus>({
  type: 'uptime',
  key: watchKey,
  load,
  every: (_items, _visible, key) => (JSON.parse(key) as Watch).every * 60_000
})

export const sites = feed.read
