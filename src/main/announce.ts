// Seul point d'affichage du point d'entrée local, des alertes Claude Code et du micro : tout ce
// que ces fonctions montrent à l'utilisateur passe par announce(). Aujourd'hui des notifications
// de Photon ; à brancher plus tard sur la mini-barre (showIslandActivity) sans toucher aux appelants.
import type { NotifySource } from '../shared/model'
import { notify, notifyAllowed } from './notify'
import { hideToast, showToast } from './toast'
import { showWindow } from './window'

export interface Announcement {
  title: string
  body?: string
  sticky?: boolean // reste jusqu'au clic
  // Indicateur d'état (micro coupé) : une seule carte par clé, retirée par withdraw(key).
  // Toujours une carte de Photon (une notification Windows ne peut pas être retirée).
  key?: string
}

const keyed = new Map<string, number>() // clé → id de la carte affichée

export function announce(source: NotifySource, a: Announcement): void {
  const options = { title: a.title, body: a.body, sticky: a.sticky }
  if (!a.key) return notify(source, options)
  withdraw(a.key)
  if (!notifyAllowed(source)) return
  const id = showToast(source, options, () => void showWindow())
  if (id !== null) keyed.set(a.key, id)
}

export function withdraw(key: string): void {
  const id = keyed.get(key)
  keyed.delete(key)
  if (id !== undefined) hideToast(id)
}
