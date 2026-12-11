// Widgets de la barre, côté fenêtre de Photon : seule elle écrit le profil. Les gestes faits dans
// la barre (src/renderer/island/Bar.svelte) arrivent ici (photon:barPatch) et partent tout de
// suite sur le disque ; Windows renvoie ensuite l'état à la barre (island:state).
import { applyBarPatch, barWidth, type BarPatch } from '../../shared/bar'
import { app, flushProfile, saveProfile } from '../state.svelte'
import { widgets } from '../widgets/registry'
import { createInstance } from './layout'

export function applyBar(patch: BarPatch): void {
  const changed = applyBarPatch(app.profile.widgets, patch, (type, settings) => {
    const manifest = Object.hasOwn(widgets, type) ? widgets[type] : undefined
    if (!manifest?.bar) return null // seuls les widgets prévus pour une ligne
    const ids = app.profile.widgets.map((w) => w.id)
    const instance = createInstance(type, manifest, ids)
    // Réglages : ceux du dépôt (image), sinon ceux du même widget dans la grille (ville, agenda…).
    const twin = app.profile.widgets.find((w) => w.type === type && !w.bar)
    instance.settings = settings ?? (twin ? JSON.parse(JSON.stringify(twin.settings)) : {})
    return { ...instance, bar: { order: 0, width: barWidth(manifest.bar.width) } }
  })
  if (!changed) return
  saveProfile()
  flushProfile()
}
