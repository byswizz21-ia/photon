// Widget externe (plugin) : affiche le plugin choisi dans le menu « Ajouter » (rubrique
// Externes), isolé dans une iframe. Pas proposé tel quel dans le menu (widgets/catalog.ts).
import PuzzlePieceIcon from 'phosphor-svelte/lib/PuzzlePieceIcon'
import type { WidgetManifest } from '../types'
import Plugin from './Plugin.svelte'

export type PluginSettings = { plugin: string; data: Record<string, unknown> }

const manifest: WidgetManifest<PluginSettings> = {
  name: 'Widget externe',
  category: 'external',
  description: 'Un widget fait par quelqu’un d’autre, installé dans le dossier des plugins.',
  icon: PuzzlePieceIcon,
  size: { w: 3, h: 2, minW: 1, minH: 1 },
  defaults: { plugin: '', data: {} },
  component: Plugin
}

export default manifest
