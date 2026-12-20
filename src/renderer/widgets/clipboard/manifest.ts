// Widget « Presse-papiers » : textes, liens, images et fichiers copiés (src/main/clipboard.ts),
// gardés après un redémarrage sauf réglage contraire ; épinglés en tête. Un clic recopie.
import ClipboardTextIcon from 'phosphor-svelte/lib/ClipboardTextIcon'
import type { WidgetManifest } from '../types'
import Clipboard from './Clipboard.svelte'

export type ClipboardSettings = { keep: boolean } // false : seuls les épinglés restent au redémarrage

const manifest: WidgetManifest<ClipboardSettings> = {
  name: 'Presse-papiers',
  category: 'tools',
  description: 'Textes, liens, images et fichiers copiés, avec recherche et épinglés.',
  icon: ClipboardTextIcon,
  size: { w: 3, h: 4, minW: 2, minH: 1 },
  defaults: { keep: true },
  component: Clipboard
}

export default manifest
