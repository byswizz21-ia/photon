// Sites épinglés (tiroir web) : seuls les liens http et https passent, même tapés sans
// « https:// ». Utilisé par le widget et revérifié côté Windows (src/main/webdrawer.ts).

const MAX_URL = 2048

export function siteUrl(text: unknown): string | null {
  if (typeof text !== 'string') return null
  const raw = text.trim()
  if (!raw || raw.length > MAX_URL) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    const web = url.protocol === 'https:' || url.protocol === 'http:'
    // Identifiants dans le lien (https://nom:mdp@site) : refusés, souvent un piège.
    return web && url.hostname && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

// « https://www.youtube.com/feed » → « youtube.com »
export function siteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
