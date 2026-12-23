import { expect, test } from 'vitest'
import { backdropScale } from './backdropScale'

test('le fond filmé n’est réduit que si le flou efface la perte', () => {
  expect([0, 3, 4, 8, 16, 120].map(backdropScale)).toEqual([1, 1, 2, 4, 8, 8])
  // Un pixel réduit ne dépasse jamais la moitié du rayon de flou.
  for (let blur = 2; blur <= 120; blur++) expect(backdropScale(blur) * 2).toBeLessThanOrEqual(blur)
})
