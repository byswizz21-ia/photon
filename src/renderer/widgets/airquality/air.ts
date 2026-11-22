// Niveaux du widget Qualité de l'air : indice européen (EAQI, échelle de l'Agence européenne pour
// l'environnement) et pollens (grains/m³), avec un conseil court.

export interface Level {
  rank: 1 | 2 | 3 | 4 | 5 | 6 // couleur --level-<rank>
  label: string
  advice: string
}

const AQI: [max: number, level: Level][] = [
  [20, { rank: 1, label: 'Bon', advice: 'Air pur : idéal pour aérer et sortir.' }],
  [40, { rank: 2, label: 'Correct', advice: 'Rien à changer, profite du dehors.' }],
  [60, { rank: 3, label: 'Moyen', advice: 'Personnes sensibles : sport dehors avec modération.' }],
  [80, { rank: 4, label: 'Mauvais', advice: 'Évite le sport intense dehors.' }],
  [100, { rank: 5, label: 'Très mauvais', advice: 'Limite les sorties, aère peu.' }],
  [Infinity, { rank: 6, label: 'Extrêmement mauvais', advice: 'Reste à l’intérieur si tu peux.' }]
]

export function aqiLevel(aqi: number): Level {
  return (AQI.find(([max]) => aqi < max) ?? AQI[AQI.length - 1])![1]
}

// ponytail: mêmes seuils pour tous les pollens (bornes du RNSA ramenées à 4 niveaux) ;
// des seuils par espèce (graminées plus allergisantes) si ça manque.
const POLLEN: [max: number, label: string, rank: Level['rank']][] = [
  [1, 'Aucun', 1],
  [10, 'Faible', 2],
  [50, 'Moyen', 3],
  [200, 'Élevé', 4],
  [Infinity, 'Très élevé', 5]
]

export function pollenLevel(value: number): { label: string; rank: Level['rank'] } {
  const [, label, rank] = POLLEN.find(([max]) => value < max) ?? POLLEN[POLLEN.length - 1]!
  return { label, rank }
}

export const POLLEN_NAMES: Record<string, string> = {
  alder: 'Aulne',
  birch: 'Bouleau',
  grass: 'Graminées',
  mugwort: 'Armoise',
  olive: 'Olivier',
  ragweed: 'Ambroisie'
}

// Pollens présents (au moins « Faible »), du plus fort au plus faible.
export function activePollens(
  pollens: Record<string, number | null>
): { id: string; value: number }[] {
  return Object.entries(pollens)
    .filter((e): e is [string, number] => e[1] !== null && e[1] >= 1 && e[0] in POLLEN_NAMES)
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => b.value - a.value)
}
