// Widget « Soleil et lune » : lever, coucher, durée du jour, heure dorée, phase de la lune et
// prochaine pleine lune. Calcul local (astro.ts) ; seules les coordonnées de la ville sont lues
// en fond par Photon (src/main/places.ts). Ville : la sienne, sinon celle du widget Météo.
import MoonStarsIcon from 'phosphor-svelte/lib/MoonStarsIcon'
import type { WidgetManifest } from '../types'
import SunMoon from './SunMoon.svelte'

export type SunMoonSettings = { city: string } // '' : ville du widget Météo

const manifest: WidgetManifest<SunMoonSettings> = {
  name: 'Soleil et lune',
  category: 'time',
  description: 'Lever et coucher du soleil, heure dorée, phase de la lune.',
  icon: MoonStarsIcon,
  size: { w: 4, h: 2, minW: 2, minH: 2 },
  defaults: { city: '' },
  component: SunMoon
}

export default manifest
