// Îlot interactif (src/main/islandActions.ts) : molette = volume, fichiers déposés sur l'Étagère.
// Logique pure, testée sans Windows.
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
