// Widget « Appel » : micro coupé ou non (bouton pour le couper), app qui l'utilise et durée.
import PhoneCallIcon from 'phosphor-svelte/lib/PhoneCallIcon'
import type { WidgetManifest } from '../types'
import Call from './Call.svelte'

export type CallSettings = Record<string, never>

const manifest: WidgetManifest<CallSettings> = {
  name: 'Appel',
  category: 'system',
  description: 'Micro coupé ou non, app qui l’utilise et durée de l’appel.',
  icon: PhoneCallIcon,
  size: { w: 3, h: 2, minW: 3, minH: 2 },
  defaults: {},
  component: Call
}

export default manifest
