// Widgets externes installés (src/main/plugins.ts), relus à l'ouverture du menu « Ajouter » et
// quand le réglage change : un plugin copié dans le dossier apparaît sans relancer Photon.
import type { PluginInfo } from '../../shared/plugins'

export const installed = $state({ list: [] as PluginInfo[], read: false })

export function readPlugins(): void {
  void window.photon
    .plugins()
    .then((list) => {
      installed.list = list
      installed.read = true
    })
    .catch((error: unknown) => console.warn(`[photon] plugins illisibles : ${String(error)}`))
}
