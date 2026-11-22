// Conversions du widget Devises à partir des taux BCE (unités pour 1 euro, euro = 1).
import { evaluate } from '../calculator/calc'

export type Rates = Record<string, number>

// Montant de `from` en `to` ; null : devise inconnue des taux.
export function convert(amount: number, from: string, to: string, rates: Rates): number | null {
  const a = rates[from]
  const b = rates[to]
  return a && b ? (amount / a) * b : null
}

// Variation d'une paire depuis le jour ouvré précédent, en % ; null : inconnue.
export function change(from: string, to: string, rates: Rates, previous: Rates): number | null {
  const now = convert(1, from, to, rates)
  const before = convert(1, from, to, previous)
  return now !== null && before !== null ? (now / before - 1) * 100 : null
}

// « EUR/USD » → ['EUR', 'USD'] ; null : paire mal écrite ou devise identique.
export function parsePair(pair: unknown): [string, string] | null {
  const match = typeof pair === 'string' ? /^([A-Z]{3})\/([A-Z]{3})$/.exec(pair) : null
  return match && match[1] !== match[2] ? [match[1] as string, match[2] as string] : null
}

// Saisie « 1 234,50 », « 12.5 » ou un calcul (« 3 × 15 ») → nombre ; null : invalide ou négatif.
export function parseInput(text: string): number | null {
  const result = evaluate(text)
  return 'value' in result && result.value >= 0 ? result.value : null
}

// Taux lisible, 5 chiffres significatifs : 1,0968 · 174,85 · 0,0057191.
export const formatRate = (rate: number): string =>
  new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 5 }).format(rate)
