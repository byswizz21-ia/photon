// Exécute une action de la télécommande (déjà passée par la liste blanche de actions.ts) avec les
// modules existants : musique, volume, micro, Lanceur. Rien d'autre n'est atteignable d'ici.
import { audio, audioVolume, toggleMute } from '../audio'
import { toggleMic } from '../mic'
import { data } from '../data'
import { currentMusic, musicControl } from '../music'
import { launch } from '../system'
import { appName, launcherApps, type RemoteAction } from './actions'

const STEP = 5 // % de volume par appui

// Noms des apps proposées au téléphone (jamais leurs chemins).
export const remoteApps = (): string[] => launcherApps(data.profile.widgets).map(appName)

// Message court affiché sur le téléphone.
export async function runRemote(command: RemoteAction): Promise<string> {
  switch (command.action) {
    case 'music:toggle':
    case 'music:next':
    case 'music:previous': {
      const service = await currentMusic()
      if (!service) return 'Aucun lecteur de musique dans Photon'
      const verb = command.action.slice('music:'.length) as 'toggle' | 'next' | 'previous'
      await musicControl(service, verb)
      return { toggle: 'Lecture / pause', next: 'Titre suivant', previous: 'Titre précédent' }[verb]
    }
    case 'volume:up':
    case 'volume:down': {
      const now = await audio()
      if (!now) return 'Son indisponible'
      const target = now.volume + (command.action === 'volume:up' ? STEP : -STEP)
      const after = await audioVolume(target)
      return after ? `Volume ${after.volume} %` : 'Son indisponible'
    }
    case 'volume:mute': {
      await toggleMute()
      const after = await audio()
      return after ? (after.muted ? 'Son coupé' : 'Son rétabli') : 'Son indisponible'
    }
    case 'mic:mute': {
      const muted = await toggleMic()
      return muted === null ? 'Aucun micro' : muted ? 'Micro coupé' : 'Micro rétabli'
    }
    case 'launch': {
      const path = launcherApps(data.profile.widgets)[command.app]
      if (!path) return 'App introuvable'
      return (await launch(path)) ? `${appName(path)} lancée` : `${appName(path)} introuvable`
    }
  }
}
