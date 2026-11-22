// Widget « Qualité de l'air » : indice européen, polluants et pollens (Open-Meteo, sans clé), lus
// en fond par Photon (src/main/airquality.ts). Ville : la sienne, sinon celle du widget Météo.
import LeafIcon from 'phosphor-svelte/lib/LeafIcon'
import type { WidgetManifest } from '../types'
import Air from './Air.svelte'

export type AirSettings = { city: string } // '' : ville du widget Météo

const manifest: WidgetManifest<AirSettings> = {
  name: 'Qualité de l’air',
  category: 'info',
  description: 'Indice européen de qualité de l’air et pollens, avec un conseil.',
  icon: LeafIcon,
  size: { w: 3, h: 2, minW: 2, minH: 2 },
  defaults: { city: '' },
  component: Air
}

export default manifest
