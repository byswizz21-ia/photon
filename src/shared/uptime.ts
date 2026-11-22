// Sites en ligne : adresse acceptée et règle des alertes (panne confirmée, retour), sans réseau.

export const MAX_SITES = 12
export const EVERY_MIN = [1, 5, 15, 30, 60] // cadences proposées, en minutes
export const DOWN_AFTER = 2 // échecs de suite avant de prévenir (un raté isolé n'est pas une panne)

// « exemple.fr » → « https://exemple.fr/ » ; null : pas une adresse http(s) sans identifiants.
export function siteUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text || text.length > 500) return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password || !url.hostname) return null
    return url.href
  } catch {
    return null
  }
}

// Nom court affiché : « exemple.fr/api ».
export const siteName = (url: string): string =>
  url
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '')

export interface SiteState {
  up: boolean | null // état confirmé ; null : pas encore connu
  fails: number // échecs de suite
  failedAt: number // heure du premier de ces échecs : début de la panne si elle se confirme
  since: number // début de l'état confirmé
}

export const freshState = (at: number): SiteState => ({
  up: null,
  fails: 0,
  failedAt: at,
  since: at
})

export type SiteAlert = { kind: 'down' } | { kind: 'up'; downFor: number }

// Nouveau test → nouvel état et alerte éventuelle. Panne confirmée après DOWN_AFTER échecs ;
// d'abord inconnu puis en panne : pas d'alerte (déjà en panne à l'ajout). « up » donne la durée.
export function nextState(
  state: SiteState,
  ok: boolean,
  at: number
): { state: SiteState; alert: SiteAlert | null } {
  if (ok) {
    const back = state.up === false
    return {
      state: { up: true, fails: 0, failedAt: at, since: state.up === true ? state.since : at },
      alert: back ? { kind: 'up', downFor: at - state.since } : null
    }
  }
  const fails = state.fails + 1
  const failedAt = fails === 1 ? at : state.failedAt
  if (state.up === false || fails < DOWN_AFTER)
    return { state: { ...state, fails, failedAt }, alert: null }
  return {
    state: { up: false, fails, failedAt, since: failedAt },
    alert: state.up === true ? { kind: 'down' } : null
  }
}
