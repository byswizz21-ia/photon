import { expect, test } from 'vitest'
import { matchesQuery } from './search'

test('recherche des réglages : accents, majuscules et débuts de mots', () => {
  expect(matchesQuery('Opacité du verre', 'opacite')).toBe(true)
  expect(matchesQuery('Rester ouvert', 'RESTER ouv')).toBe(true)
  expect(matchesQuery('Sons', 'son')).toBe(true)
  expect(matchesQuery('Personnalisée', 'son')).toBe(false)
  expect(matchesQuery("Fond d'écran", 'ecran')).toBe(true)
  expect(matchesQuery('Réduire les animations', 'anim zzz')).toBe(false)
  expect(matchesQuery('Peu importe', '  ')).toBe(true)
})
