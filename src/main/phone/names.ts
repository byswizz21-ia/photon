// Noms des fichiers reçus du téléphone : jamais de chemin (pas de « ..\ »), jamais un nom
// interdit par Windows, jamais d'écrasement (« photo (2).jpg »).

// « nul .txt » vise aussi le périphérique NUL (espaces ignorés avant l'extension).
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i
const MAX_LENGTH = 150 // caractères : marge sous la limite de 260 du chemin complet

export function safeName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ''
  const name = base
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '_') // contrôle, format (U+202E « gpj.exe »), interdits par Windows
    .replace(/^[\s.]+|[\s.]+$/g, '') // « .. », espaces et points en bord de nom
  if (!name) return 'fichier'
  const safe = RESERVED.test(name) ? `_${name}` : name
  if (safe.length <= MAX_LENGTH) return safe
  const dot = safe.lastIndexOf('.')
  const ext = dot > 0 && safe.length - dot <= 16 ? safe.slice(dot) : ''
  return safe.slice(0, MAX_LENGTH - ext.length) + ext
}

// n-ième essai : « photo.jpg », « photo (2).jpg », « photo (3).jpg »…
export function numbered(name: string, n: number): string {
  if (n <= 1) return name
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

// En-tête Content-Disposition d'un téléchargement : repli ASCII + nom exact en UTF-8 (RFC 6266).
export function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_')
  const utf8 = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  )
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`
}
