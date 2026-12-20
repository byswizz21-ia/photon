// Raccourcis globaux (Photon, barre de commande, compagnon) : le raccourci choisi, sinon le premier repli
// que Windows laisse libre et que l'autre raccourci de Photon n'occupe pas.
import { globalShortcut } from 'electron'

// Touches maintenues : Windows répète l'appel (Electron ne demande pas MOD_NOREPEAT).
// On ignore tout appel arrivé moins de 550 ms après le précédent (délai de répétition par défaut).
const REPEAT_MS = 550

const active = new Map<string, string>() // rôle → raccourci enregistré

export function registerShortcut(
  role: string,
  preferred: string,
  fallbacks: readonly string[],
  onPress: () => void
): string | null {
  unregisterShortcut(role)
  const taken = new Set(active.values())
  let lastPress = 0
  const press = (): void => {
    const now = Date.now()
    const repeated = now - lastPress < REPEAT_MS
    lastPress = now
    if (!repeated) onPress()
  }
  // '' : raccourci désactivé, l'ancien est seulement libéré.
  const candidates = [preferred, ...fallbacks.filter((s) => s !== preferred)].filter(Boolean)
  for (const accelerator of candidates.filter((s) => !taken.has(s))) {
    try {
      if (globalShortcut.register(accelerator, press)) {
        active.set(role, accelerator)
        return accelerator
      }
    } catch {
      // accélérateur invalide (settings.json édité à la main) : on passe au suivant
    }
    console.warn(`[photon] raccourci indisponible : ${accelerator}`)
  }
  return null
}

// Fonction désactivée (barre de jeu) : son raccourci est rendu à Windows.
// Raccourci retiré (réglage vidé) : libéré pour Windows et les autres rôles.
// Raccourci « aucun » ou compagnon désactivé : la combinaison est rendue à Windows.
export function unregisterShortcut(role: string): void {
  const previous = active.get(role)
  if (previous) globalShortcut.unregister(previous)
  active.delete(role)
}
