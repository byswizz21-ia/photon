// Widget « Calculatrice » : + − × ÷ %, parenthèses, puissances, décimales à virgule, derniers
// calculs gardés dans le profil. Analyseur maison (calc.ts), jamais eval.
import CalculatorIcon from 'phosphor-svelte/lib/CalculatorIcon'
import type { WidgetManifest } from '../types'
import Calculator from './Calculator.svelte'

export type CalcEntry = { expr: string; value: number }
export type CalculatorSettings = { history: CalcEntry[] } // le plus récent d'abord

export const MAX_HISTORY = 12

const manifest: WidgetManifest<CalculatorSettings> = {
  name: 'Calculatrice',
  category: 'tools',
  description: 'Calculs au clavier ou au pavé, avec les derniers résultats à copier.',
  icon: CalculatorIcon,
  size: { w: 3, h: 4, minW: 2, minH: 3 },
  defaults: { history: [] },
  component: Calculator
}

export default manifest
