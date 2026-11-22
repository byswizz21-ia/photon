// Widget « Accès rapides » : Wi-Fi, Bluetooth, mode d'alimentation (basculés d'un clic) ; mode
// avion, lumière nocturne, économiseur de batterie et Ne pas déranger ouvrent les Paramètres.
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon'
import type { WidgetManifest } from '../types'
import Quick from './Quick.svelte'

export type QuickSettings = Record<string, never>

const manifest: WidgetManifest<QuickSettings> = {
  name: 'Accès rapides',
  category: 'system',
  description: "Wi-Fi, Bluetooth, mode d'alimentation, lumière nocturne et mode avion.",
  icon: SquaresFourIcon,
  size: { w: 4, h: 3, minW: 2, minH: 2 },
  defaults: {},
  component: Quick
}

export default manifest
