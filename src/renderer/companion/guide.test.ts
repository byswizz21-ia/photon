import { expect, test } from 'vitest'
import { guideAvoid, guideMarks, spotPath } from './guide'

const area = { x: 1920, y: -200, width: 2560, height: 1400 }
const mark = (x: number, y: number, label = '', to: { x: number; y: number } | null = null) => ({
  rect: { x, y, width: 100, height: 40 },
  label,
  to
})

test('repère : coordonnées du calque, étiquette dessous ou à droite près des bords', () => {
  const [a, b] = guideMarks([mark(2920, 300, 'Ici'), mark(4300, -198, 'Là')], area)
  expect(a?.box).toEqual({ x: 995, y: 495, width: 110, height: 50 })
  expect(a).toMatchObject({ below: false, end: false, arrow: null })
  expect(b).toMatchObject({ below: true, end: true })
})

test('repère dans la barre des tâches : trait visible au bord ; autre écran : rien', () => {
  const [bar] = guideMarks([mark(2920, 1210)], area)
  expect(bar?.box.y).toBe(1392)
  expect(bar?.box.height).toBe(8)
  expect(guideMarks([mark(500, 300)], area)).toEqual([])
})

test('flèche, voile percé et zones à ne pas cacher', () => {
  const marks = guideMarks([mark(2920, 300, 'Glisse', { x: 3420, y: 700 })], area)
  expect(marks[0]?.arrow).toEqual({ x1: 1050, y1: 520, x2: 1500, y2: 900 })
  expect(marks[0]?.below).toBe(false)
  const [up] = guideMarks([mark(2920, 300, 'Glisse', { x: 2970, y: 100 })], area)
  expect(up?.below).toBe(true) // la flèche ne traverse pas l'étiquette
  expect(spotPath(marks, area).match(/M/g)).toHaveLength(2)
  expect(guideAvoid(marks)).toHaveLength(2)
})
