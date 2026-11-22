// Avancement du jour, de la semaine (lundi → dimanche), du mois, de l'année ou d'une période
// choisie, en heure locale. Calcul pur : le widget le relit toutes les 30 s, Photon ouvert.

export const SPANS = {
  day: 'Jour',
  week: 'Semaine',
  month: 'Mois',
  year: 'Année'
} as const
export type SpanKind = keyof typeof SPANS

export interface Span {
  start: number // ms
  end: number
}

export function spanOf(kind: SpanKind, now: Date): Span {
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()
  if (kind === 'day')
    return { start: new Date(y, m, d).getTime(), end: new Date(y, m, d + 1).getTime() }
  if (kind === 'week') {
    const monday = d - ((now.getDay() + 6) % 7)
    return { start: new Date(y, m, monday).getTime(), end: new Date(y, m, monday + 7).getTime() }
  }
  if (kind === 'month')
    return { start: new Date(y, m, 1).getTime(), end: new Date(y, m + 1, 1).getTime() }
  return { start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime() }
}

// « 2026-12-25 » → minuit local ; null : date absente ou invalide.
export function parseDay(text: unknown): number | null {
  const match = typeof text === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) : null
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.getDate() === Number(match[3]) ? date.getTime() : null
}

// Période « du … au … » (fin incluse : jusqu'au soir du jour choisi) ; null : incomplète ou à l'envers.
export function customSpan(since: unknown, until: unknown): Span | null {
  const start = parseDay(since)
  const last = parseDay(until)
  if (start === null || last === null) return null
  const d = new Date(last)
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  return end > start ? { start, end } : null
}

export const ratio = (span: Span, now: number): number =>
  Math.min(1, Math.max(0, (now - span.start) / (span.end - span.start)))

// Temps restant lisible : « 42 min », « 9 h 05 », « 3 j 4 h », « 120 j ».
export function leftLabel(ms: number): string {
  if (ms <= 0) return 'terminé'
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, '0')}`
  const days = Math.floor(hours / 24)
  return days < 30 ? `${days} j ${hours % 24} h` : `${days} j`
}

// Numéro de semaine ISO 8601 (la semaine 1 contient le premier jeudi de l'année).
export function isoWeek(now: Date): number {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)) // jeudi de la semaine
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  const days = (d.getTime() - jan4.getTime()) / 86_400_000
  return 1 + Math.round((days - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7)
}
