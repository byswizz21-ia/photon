// Widget « Enregistrer » : filme un écran ou une fenêtre avec le son du PC (et le micro au
// choix), dans Vidéos › Photon. Raccourci global optionnel, réglé dans le widget.
import RecordIcon from 'phosphor-svelte/lib/RecordIcon'
import type { WidgetManifest } from '../types'
import Record from './Record.svelte'

export type RecordSettings = {
  sound: boolean // son du PC
  mic: boolean // micro mixé au son du PC
  shortcut: string // '' : aucun raccourci global (RECORD_SHORTCUTS sinon)
}

const manifest: WidgetManifest<RecordSettings> = {
  name: 'Enregistrer',
  category: 'media',
  description: 'Enregistre l’écran ou une fenêtre, avec le son du PC et le micro.',
  icon: RecordIcon,
  size: { w: 4, h: 3, minW: 3, minH: 2 },
  defaults: { sound: true, mic: false, shortcut: '' },
  component: Record
}

export default manifest
