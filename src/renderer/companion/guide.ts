// Repères du mode prof, logique pure : zones de l'écran → dessin dans le calque.
import type { GuideMark } from '../../shared/api'
import type { Bounds } from '../../shared/model'

const PAD = 5 // le contour déborde un peu de l'élément
const EDGE = 8 // repère hors du calque (barre des tâches) : trait lumineux de cette épaisseur au bord
const LABEL_H = 34 // place d'une étiquette, écart compris

export interface GuideBox {
  box: Bounds // contour, en coordonnées du calque
  label: string
  below: boolean // étiquette sous le contour : pas la place au-dessus
  end: boolean // étiquette calée à droite : élément près du bord droit
  arrow: { x1: number; y1: number; x2: number; y2: number } | null
}

// Bornes d'un côté dans [0, size], au moins EDGE de large.
function span(from: number, to: number, size: number): [number, number] {
  const a = Math.min(Math.max(from, 0), size - EDGE)
  return [a, Math.max(Math.min(to, size), a + EDGE)]
}

// Écran du calque plus sa barre des tâches : au-delà, le repère est sur un autre écran.
const TASKBAR = 80
const near = (rect: Bounds, area: Bounds): boolean => {
  const x = rect.x + rect.width / 2 - area.x
  const y = rect.y + rect.height / 2 - area.y
  return x > -TASKBAR && x < area.width + TASKBAR && y > -TASKBAR && y < area.height + TASKBAR
}

export function guideMarks(marks: readonly GuideMark[], area: Bounds): GuideBox[] {
  return marks
    .filter((mark) => near(mark.rect, area))
    .map(({ rect, label, to }) => {
      const left = rect.x - area.x - PAD
      const top = rect.y - area.y - PAD
      const [x1, x2] = span(left, left + rect.width + 2 * PAD, area.width)
      const [y1, y2] = span(top, top + rect.height + 2 * PAD, area.height)
      return {
        box: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
        label,
        below: y1 < LABEL_H || (to !== null && to.y - area.y < y1), // flèche vers le haut : dessous
        end: x1 > area.width * 0.75,
        arrow: to
          ? { x1: (x1 + x2) / 2, y1: (y1 + y2) / 2, x2: to.x - area.x, y2: to.y - area.y }
          : null
      }
    })
}

// Voile plein écran percé autour de chaque repère (fill-rule evenodd).
export const spotPath = (marks: readonly GuideBox[], area: Bounds): string =>
  [
    `M0 0H${area.width}V${area.height}H0Z`,
    ...marks.map(({ box: b }) => `M${b.x} ${b.y}h${b.width}v${b.height}h${-b.width}Z`)
  ].join('')

// Zones que la bulle évite : repères et leur étiquette, départ et arrivée des flèches.
export const guideAvoid = (marks: readonly GuideBox[]): Bounds[] =>
  marks.flatMap(({ box, label, below, arrow }) => [
    {
      x: box.x,
      y: box.y - (label && !below ? LABEL_H : 0),
      width: box.width,
      height: box.height + (label ? LABEL_H : 0)
    },
    ...(arrow ? [{ x: arrow.x2 - 30, y: arrow.y2 - 30, width: 60, height: 60 }] : [])
  ])
