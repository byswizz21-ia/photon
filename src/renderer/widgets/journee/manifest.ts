// Widget « Ma journée » : emploi du temps, tâches et habitudes du jour dans Cap (app
// d'organisation), cochables. Aucun réglage dans le profil : la connexion vit dans src/main/journee.ts.
import SunHorizonIcon from 'phosphor-svelte/lib/SunHorizonIcon'
import type { WidgetManifest } from '../types'
import Journee from './Journee.svelte'

export type JourneeSettings = Record<string, never>

const manifest: WidgetManifest<JourneeSettings> = {
  name: 'Ma journée',
  category: 'organize',
  description: 'Emploi du temps, tâches et habitudes du jour dans Cap, à cocher.',
  icon: SunHorizonIcon,
  size: { w: 4, h: 3, minW: 3, minH: 3 },
  defaults: {},
  component: Journee
}

export default manifest
