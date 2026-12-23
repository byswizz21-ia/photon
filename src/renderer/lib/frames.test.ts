import { expect, test } from 'vitest'
import { frameWait } from './frames'

test('attente avant la prochaine image', () => {
  expect(frameWait(1000, 1000, 30)).toBeCloseTo(29.3, 1) // juste dessinée : presque un intervalle
  expect(frameWait(1000, 1032, 30)).toBe(0) // image due : tout de suite
  expect(frameWait(1000, 5000, 60)).toBe(0) // boucle en retard : pas de rattrapage
})
