// Widget « Devises » : convertisseur et paires favorites, taux de référence de la BCE lus en fond
// par Photon (src/main/currency.ts, Frankfurter). Aucun appel réseau à l'ouverture.
import CurrencyEurIcon from 'phosphor-svelte/lib/CurrencyEurIcon'
import type { WidgetManifest } from '../types'
import Currency from './Currency.svelte'

export type CurrencySettings = {
  amount: string // saisie libre (« 100 », « 3 × 15 »)
  from: string // code ISO 4217
  to: string
  pairs: string[] // favorites, « EUR/USD »
}

const manifest: WidgetManifest<CurrencySettings> = {
  name: 'Devises',
  category: 'info',
  description: 'Conversion entre devises et paires favorites, au taux du jour de la BCE.',
  icon: CurrencyEurIcon,
  size: { w: 3, h: 3, minW: 2, minH: 2 },
  defaults: { amount: '100', from: 'EUR', to: 'USD', pairs: ['EUR/USD', 'EUR/GBP', 'EUR/CHF'] },
  component: Currency
}

export default manifest
