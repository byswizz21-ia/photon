// Widget « Tuiles » : valeurs poussées par tes scripts (POST /tile du point d'entrée local).
import SquaresFourIcon from 'phosphor-svelte/lib/SquaresFourIcon'
import type { WidgetManifest } from '../types'
import Tiles from './Tiles.svelte'

export type TilesSettings = Record<string, never>

const manifest: WidgetManifest<TilesSettings> = {
  name: 'Tuiles',
  category: 'dev',
  description: 'Valeurs envoyées par tes scripts au point d’entrée local de Photon.',
  icon: SquaresFourIcon,
  size: { w: 4, h: 2, minW: 2, minH: 2 },
  defaults: {},
  component: Tiles
}

export default manifest
