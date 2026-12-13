// Visuels des réponses de Claude : un bloc ```visuel contenant du JSON, validé ici puis dessiné par
// Visual.svelte (texte et SVG Svelte, jamais de HTML injecté). Tout ce qui sort des bornes est
// refusé : le bloc s'affiche alors comme un graphique illisible, sans planter la bulle.

export const VISUAL_LANG = 'visuel'

export interface Datum {
  label: string
  value: number
}

export interface Gauge extends Datum {
  max: number
  unit: string
}

export interface Figure {
  label: string
  value: string // déjà mis en forme par Claude (« 12 °C », « 3 »)
  detail: string
}

export type Visual =
  | { kind: 'bars'; title: string; unit: string; data: Datum[] }
  | { kind: 'gauges'; data: Gauge[] }
  | { kind: 'line'; title: string; unit: string; data: Datum[] }
  | { kind: 'figures'; data: Figure[] }

const MAX_LABEL = 40
const MAX_BARS = 8
const MAX_GAUGES = 4
const MAX_POINTS = 24
const MAX_FIGURES = 4

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const text = (v: unknown, max = MAX_LABEL): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : ''

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// Liste bornée : null si ce n'est pas un tableau, si un élément est invalide ou si elle est trop
// longue ou trop courte (Claude se trompe : mieux vaut ne rien dessiner que dessiner faux).
function list<T>(
  v: unknown,
  min: number,
  max: number,
  item: (raw: unknown) => T | null
): T[] | null {
  if (!Array.isArray(v) || v.length < min || v.length > max) return null
  const items = v.map(item)
  return items.every((i): i is T => i !== null) ? items : null
}

const datum = (raw: unknown): Datum | null =>
  isObject(raw) && finite(raw.valeur) && text(raw.label)
    ? { label: text(raw.label), value: raw.valeur }
    : null

const gauge = (raw: unknown): Gauge | null => {
  const d = datum(raw)
  if (!d || !isObject(raw) || !finite(raw.max) || raw.max <= 0) return null
  return { ...d, max: raw.max, unit: text(raw.unite, 8) }
}

const figure = (raw: unknown): Figure | null =>
  isObject(raw) && text(raw.label) && text(raw.valeur, 16)
    ? {
        label: text(raw.label),
        value: [text(raw.valeur, 16), text(raw.unite, 8)].filter(Boolean).join(' '),
        detail: text(raw.detail)
      }
    : null

export function parseVisual(source: string): Visual | null {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return null
  }
  if (!isObject(raw)) return null
  const title = text(raw.titre, 60)
  const unit = text(raw.unite, 8)
  switch (raw.type) {
    case 'barres': {
      const data = list(raw.donnees, 1, MAX_BARS, datum)
      return data && data.every((d) => d.value >= 0) ? { kind: 'bars', title, unit, data } : null
    }
    case 'jauges': {
      const data = list(raw.donnees, 1, MAX_GAUGES, gauge)
      return data ? { kind: 'gauges', data } : null
    }
    case 'courbe': {
      const data = list(raw.donnees, 2, MAX_POINTS, datum)
      return data ? { kind: 'line', title, unit, data } : null
    }
    case 'chiffres': {
      const data = list(raw.donnees, 1, MAX_FIGURES, figure)
      return data ? { kind: 'figures', data } : null
    }
    default:
      return null
  }
}

// Valeur lisible en français : 1 décimale sous 10, entier au-delà, espace insécable avant l'unité.
export function formatValue(value: number, unit = ''): string {
  const shown = (
    Number.isInteger(value) ? String(value) : value.toFixed(Math.abs(value) < 10 ? 1 : 0)
  ).replace('.', ',')
  return unit ? `${shown}\u00a0${unit}` : shown
}

// Part d'une valeur sur son maximum, bornée à [0, 1].
export const ratio = (value: number, max: number): number =>
  max > 0 ? Math.min(1, Math.max(0, value / max)) : 0

// Courbe dans une boîte width × height (marge pad) : points SVG et extrêmes à étiqueter.
export function linePoints(
  data: readonly Datum[],
  width: number,
  height: number,
  pad: number
): { x: number; y: number }[] {
  const values = data.map((d) => d.value)
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  const step = data.length > 1 ? (width - pad * 2) / (data.length - 1) : 0
  return data.map((d, i) => ({
    x: pad + i * step,
    y: pad + (1 - (d.value - min) / span) * (height - pad * 2)
  }))
}
