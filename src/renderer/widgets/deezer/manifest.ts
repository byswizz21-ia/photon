// Deezer : lecteur caché piloté depuis Photon (connexion Deezer une fois, via « Se connecter »).
// Options : design « Sobre » ou « Adapté », notification au changement de morceau, accent de
// l'app pris sur la pochette.
import WaveformIcon from 'phosphor-svelte/lib/WaveformIcon'
import { MUSIC_DEFAULTS, musicMinSize, type MusicSettings } from '../../lib/MusicPlayer.svelte'
import type { WidgetManifest } from '../types'
import Deezer from './Deezer.svelte'
import BarDeezer from './BarDeezer.svelte'

const manifest: WidgetManifest<MusicSettings> = {
  name: 'Deezer',
  category: 'media',
  description: 'Écoute Deezer sans ouvrir de fenêtre.',
  icon: WaveformIcon,
  size: { w: 4, h: 2, minW: 2, minH: 2 },
  defaults: MUSIC_DEFAULTS,
  minSize: musicMinSize,
  component: Deezer,
  bar: { width: 230, component: BarDeezer } // capsule de la barre
}

export default manifest
