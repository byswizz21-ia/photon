// Widget « Progression » : part écoulée du jour, de la semaine, du mois, de l'année et, au choix,
// d'une période jusqu'à une date. Calcul local, relu seulement Photon ouvert.
import ChartBarIcon from 'phosphor-svelte/lib/ChartBarIcon'
import type { WidgetManifest } from '../types'
import Progress from './Progress.svelte'
import type { SpanKind } from './progress'

export type ProgressSettings = {
  bars: SpanKind[] // barres affichées, dans l'ordre de SPANS
  title: string // nom de la période personnelle ; '' = « Jusqu'au … »
  since: string // « 2026-11-01 » ; '' = pas de période personnelle
  until: string
}

const manifest: WidgetManifest<ProgressSettings> = {
  name: 'Progression',
  category: 'time',
  description: 'Part écoulée du jour, de la semaine, du mois, de l’année ou jusqu’à une date.',
  icon: ChartBarIcon,
  size: { w: 3, h: 2, minW: 2, minH: 2 },
  defaults: { bars: ['day', 'week', 'month', 'year'], title: '', since: '', until: '' },
  component: Progress
}

export default manifest
