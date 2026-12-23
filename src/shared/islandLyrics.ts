// Paroles en direct de l'îlot (src/main/islandMusic.ts) : qui a le droit de les chercher, et
// quelle ligne montrer à un instant donné (horloge de la fenêtre de l'îlot, recalée si elle dérive).
import type { LyricLine, MusicService } from './api'
import type { IslandSettings, WidgetInstance } from './model'

export interface IslandLyrics {
  lines: LyricLine[]
  time: number // secondes lues dans le lecteur au moment `at`
  at: number // ms (Date.now) de la lecture ; 0 : en pause, la position n'avance pas
}

// Chercher des paroles envoie titre et artiste à LRCLIB. « auto » : seulement si un widget du
// service qui joue les affiche déjà (même règle que src/renderer/lib/music/MusicWidget.svelte :
// réglage du widget, ou design « Adapté » de Spotify tant qu'il n'y a pas touché), ou si son
// lecteur est dans la barre ou le dock : l'îlot y tient lieu de paroles (sauf paroles coupées).
export function islandLyricsOn(
  setting: IslandSettings['lyrics'],
  service: MusicService | null,
  widgets: readonly (Pick<WidgetInstance, 'type' | 'settings'> &
    Pick<Partial<WidgetInstance>, 'bar'>)[]
): boolean {
  if (setting !== 'auto') return setting === 'on'
  return widgets.some((widget) => {
    if (!service || widget.type !== service) return false
    const { lyrics, design } = widget.settings
    if (lyrics === 'off') return false
    return (
      lyrics === 'on' || widget.bar !== undefined || (service === 'spotify' && design === 'custom')
    )
  })
}

// Position de lecture (s) à l'instant `now` (ms).
export const lyricsPosition = (l: Pick<IslandLyrics, 'time' | 'at'>, now: number): number =>
  l.at ? l.time + Math.max(0, now - l.at) / 1000 : l.time

// Lecture relue à l'instant `now` : l'ancienne est gardée tant que son horloge tombe juste, la
// fenêtre avance alors seule et ne reçoit rien (sinon tout l'état, paroles comprises, toutes les 2 s).
const DRIFT_S = 0.25
export function steadyLyrics(
  previous: IslandLyrics | null,
  next: IslandLyrics,
  now: number
): IslandLyrics {
  const same = previous?.lines === next.lines && previous.at > 0 === next.at > 0
  return same && Math.abs(lyricsPosition(previous, now) - next.time) < DRIFT_S ? previous : next
}

// Ligne chantée à `seconds` ; '' avant la première ligne (intro : le titre reste affiché).
export function lyricAt(lines: readonly LyricLine[], seconds: number): string {
  return lines.findLast((line) => line.time <= seconds)?.text ?? ''
}
