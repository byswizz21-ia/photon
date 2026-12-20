// Widget « Étagère » : fichiers posés de côté depuis l'Explorateur, à ressortir par glisser vers
// une autre app ; partage avec le téléphone par QR code (même Wi-Fi) et télécommande en option.
// La liste des fichiers est commune à tous les profils (src/main/shelf.ts, data/shelf.json).
import TrayIcon from 'phosphor-svelte/lib/TrayIcon'
import type { WidgetManifest } from '../types'
import Shelf from './Shelf.svelte'

export type ShelfSettings = { remote: boolean } // téléphone en télécommande, désactivé par défaut

const manifest: WidgetManifest<ShelfSettings> = {
  name: 'Étagère',
  category: 'tools',
  description:
    'Pose des fichiers de côté, ressors-les par glisser ou envoie-les sur ton téléphone.',
  icon: TrayIcon,
  size: { w: 4, h: 4, minW: 3, minH: 3 },
  defaults: { remote: false },
  component: Shelf
}

export default manifest
