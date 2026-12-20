// Îlot interactif (src/main/islandActions.ts) : molette = volume, fichiers déposés sur l'Étagère,
// lecteur posé sur le bureau. Logique pure, testée sans Windows.
import type { IslandActivity } from './island'

// Molette : 100 px par cran (souris Windows), un cran = 2 %, 10 crans au plus par envoi groupé.
export const WHEEL = { notch: 100, lineNotch: 3, step: 2, maxSteps: 10 } as const

// deltaY cumulé → crans entiers ; le reste attend (pavé tactile : petits deltas). Molette vers
// le haut (deltaY < 0) = plus fort. deltaMode 1 : en lignes (3 par cran).
export function wheelSteps(
  rest: number,
  deltaY: number,
  deltaMode = 0
): { steps: number; rest: number } {
  const delta = deltaMode === 1 ? (deltaY * WHEEL.notch) / WHEEL.lineNotch : deltaY
  if (!Number.isFinite(delta) || deltaMode === 2) return { steps: 0, rest }
  const total = rest - delta
  const steps = Math.trunc(total / WHEEL.notch) || 0
  return { steps, rest: total - steps * WHEEL.notch }
}

// Nouveau volume (0 à 100) après des crans, bornés : jamais de 0 → 100 d'un coup.
export function nextVolume(level: number, steps: number): number {
  const n = Math.max(-WHEEL.maxSteps, Math.min(WHEEL.maxSteps, Math.trunc(steps) || 0))
  return Math.min(100, Math.max(0, Math.round(level) + n * WHEEL.step))
}

// Même id que le pop-up volume de Windows (src/shared/hud.ts) : une seule pilule à l'écran.
export const volumeActivity = (label: string, level: number): IslandActivity => ({
  id: 'hud-volume',
  kind: 'volume',
  title: label,
  body: `${level} %`,
  progress: level / 100,
  durationMs: 1500
})

// Fichiers déposés sur l'îlot : combien sont arrivés sur l'Étagère.
export function dropActivity(added: number, dropped: number): IslandActivity {
  const base = { id: 'island-drop', kind: 'shelf', durationMs: 2500 }
  if (added > 0)
    return {
      ...base,
      title: added === 1 ? "1 fichier sur l'Étagère" : `${added} fichiers sur l'Étagère`
    }
  return {
    ...base,
    title: "Rien d'ajouté",
    body: dropped > 0 ? "Déjà sur l'Étagère, ou dossier" : undefined
  }
}

// Lecteur détaché de l'îlot : widget du service déjà dans le profil (jamais de doublon), épinglé
// ou non, sinon un nouveau ; le bureau a 8 places au plus.
export type DetachPlan =
  { do: 'already' } | { do: 'full' } | { do: 'pin'; id: string } | { do: 'add' }

export function detachPlan(
  widgets: { id: string; type: string; desk?: unknown }[],
  type: string,
  maxDesk: number
): DetachPlan {
  const found = widgets.find((w) => w.type === type)
  if (found?.desk) return { do: 'already' }
  if (widgets.filter((w) => w.desk).length >= maxDesk) return { do: 'full' }
  return found ? { do: 'pin', id: found.id } : { do: 'add' }
}

export function detachActivity(plan: DetachPlan, player: string): IslandActivity {
  const base = { id: 'island-detach', kind: 'desk', durationMs: 2500 }
  if (plan.do === 'already') return { ...base, title: 'Déjà sur le bureau', body: player }
  if (plan.do === 'full') return { ...base, title: 'Bureau plein', body: '8 widgets au plus' }
  return { ...base, title: 'Lecteur posé sur le bureau', body: player }
}
