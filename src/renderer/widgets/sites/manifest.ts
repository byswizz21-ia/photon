// Widget « Sites épinglés » : des sites ouverts d'un clic dans un tiroir de Photon (page isolée,
// sans accès à Photon ni à Windows), en version ordinateur ou téléphone.
import PushPinIcon from 'phosphor-svelte/lib/PushPinIcon'
import type { WidgetManifest } from '../types'
import Sites from './Sites.svelte'

export type SitesSettings = {
  sites: string[] // liens http(s) complets
  mobile: boolean // version téléphone des sites, tiroir étroit
}

const manifest: WidgetManifest<SitesSettings> = {
  name: 'Sites épinglés',
  category: 'tools',
  description: 'Tes sites favoris ouverts dans un tiroir, sans quitter Photon.',
  icon: PushPinIcon,
  size: { w: 3, h: 3, minW: 2, minH: 2 },
  defaults: { sites: [], mobile: false },
  component: Sites
}

export default manifest
