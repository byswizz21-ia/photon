// Widgets épinglés sur le bureau, côté fenêtre de Photon : seule elle écrit le profil. Les gestes
// faits dans les fenêtres épinglées (déplacer, redimensionner, réglages, désépingler) arrivent
// ici (photon:deskPatch) et partent tout de suite sur le disque.
import type { DeskPatch } from '../../shared/api'
import { MAX_DESK, parseDesk } from '../../shared/model'
import { app, flushProfile, saveProfile } from '../state.svelte'

export const pinnedCount = (): number => app.profile.widgets.filter((w) => w.desk).length

export function applyDeskPatch(patch: DeskPatch): void {
  const widget = app.profile.widgets.find((w) => w.id === patch.id)
  if (!widget) return
  if (patch.desk === null) delete widget.desk
  else if (patch.desk) {
    const desk = parseDesk(patch.desk)
    if (desk) widget.desk = desk
  }
  if (patch.settings) widget.settings = { ...widget.settings, ...patch.settings }
  saveProfile()
  flushProfile()
}

// Bouton de la carte (mode édition) : épingle à la taille de la carte, ou désépingle.
export function togglePin(id: string, card: HTMLElement | undefined): void {
  const widget = app.profile.widgets.find((w) => w.id === id)
  if (!widget) return
  if (widget.desk) return applyDeskPatch({ id, desk: null })
  if (pinnedCount() >= MAX_DESK) return
  const box = card?.getBoundingClientRect()
  window.photon.deskPin(id, box?.width ?? 300, box?.height ?? 200)
}
