// Taux de change (widget Devises) : Frankfurter, taux de référence de la BCE (gratuit, sans clé),
// publiés chaque jour ouvré vers 16 h. Lus en fond toutes les 3 h ; l'interface lit le cache.
import type { CurrencyRates, Feed } from '../shared/api'
import { backgroundFeed } from './feeds'
import { getJson, num, obj } from './web'

const EVERY_MS = 3 * 60 * 60_000
const API = 'https://api.frankfurter.dev/v1/'
const DAYS_BACK = 10 // fenêtre assez large pour 2 jours ouvrés, fériés compris
const CODE = /^[A-Z]{3}$/

// Série { "2026-11-17": { USD: 1.09 }, … } → les deux derniers jours, euro ajouté (1).
export function parseSeries(json: unknown): CurrencyRates {
  const series = obj(obj(json)['rates'])
  const dates = Object.keys(series)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
  const day = (date: string | undefined): Record<string, number> => {
    if (!date) return {}
    const rates: Record<string, number> = { EUR: 1 }
    for (const [code, value] of Object.entries(obj(series[date]))) {
      const rate = num(value)
      if (CODE.test(code) && rate !== null && rate > 0) rates[code] = rate
    }
    return rates
  }
  const date = dates.at(-1)
  if (!date) throw new Error('aucun taux')
  return { date, rates: day(date), previous: day(dates.at(-2)) }
}

const feed = backgroundFeed<CurrencyRates>({
  type: 'currency',
  key: () => 'ecb',
  load: async () => {
    const start = new Date(Date.now() - DAYS_BACK * 86_400_000).toISOString().slice(0, 10)
    return [parseSeries(await getJson(`${API}${start}..?base=EUR`))]
  },
  every: () => EVERY_MS
})

// Une seule clé (« ecb ») : jamais null.
export const currencies = (): Feed<CurrencyRates> =>
  feed.read({}) ?? { items: [], updatedAt: null, error: null }
