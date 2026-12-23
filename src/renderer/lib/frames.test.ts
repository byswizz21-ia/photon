import { afterEach, expect, test, vi } from 'vitest'
import { nextFrame, slotAfter, turnEnd } from './frames'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('créneaux communs', () => {
  expect(slotAfter(1000, 30)).toBeCloseTo(1033.3, 1)
  expect(slotAfter(996, 30)).toBeCloseTo(1033.3, 1) // minuteur pile à l'heure : pas deux fois le même
  expect(slotAfter(1020, 30)).toBeCloseTo(1033.3, 1) // boucle décalée : elle rejoint la grille
  for (let k = 1; k < 2000; k++)
    expect(slotAfter(((2 * k - 1) * 1000) / 60, 60)).toBe(slotAfter(((k - 1) * 1000) / 30, 30))
})

test('une seule image pour toutes les boucles d’un créneau', () => {
  vi.useFakeTimers()
  const frames: ((time: number) => void)[] = []
  vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => frames.push(run))
  vi.stubGlobal('reportError', vi.fn())
  vi.stubGlobal('document', { hidden: false })
  const [bars, title, gone] = [vi.fn(), vi.fn(), vi.fn()]
  nextFrame(
    () => {
      throw new Error('plantage')
    },
    1,
    30
  )
  nextFrame(bars, 1, 30)
  nextFrame(title, 1, 30)
  nextFrame(gone, 1, 30)()
  vi.advanceTimersByTime(40)
  expect(frames).toHaveLength(1)
  frames[0]!(7)
  expect(bars).toHaveBeenCalledWith(7)
  expect(title).toHaveBeenCalledWith(7)
  expect(gone).not.toHaveBeenCalled()
  nextFrame(gone, 1, 30)() // seule et annulée : aucune image demandée
  vi.advanceTimersByTime(40)
  expect(frames).toHaveLength(1)
})

test('fin du tour en cours', () => {
  expect(turnEnd(0, 0, 5000)).toBe(0) // déjà au repos
  expect(turnEnd(5200, 0, 5000)).toBe(10000)
  expect(turnEnd(100, -300, 1000)).toBe(700) // délai négatif
})
