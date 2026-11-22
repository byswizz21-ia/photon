import { expect, test } from 'vitest'
import { activePollens, aqiLevel, pollenLevel } from './air'

test('qualité de l’air : niveaux de l’indice européen', () => {
  expect(aqiLevel(0).label).toBe('Bon')
  expect(aqiLevel(19.9).rank).toBe(1)
  expect(aqiLevel(20).label).toBe('Correct')
  expect(aqiLevel(55).label).toBe('Moyen')
  expect(aqiLevel(79).rank).toBe(4)
  expect(aqiLevel(99).rank).toBe(5)
  expect(aqiLevel(250).label).toBe('Extrêmement mauvais')
})

test('pollens : niveaux et liste des présents', () => {
  expect(pollenLevel(0).label).toBe('Aucun')
  expect(pollenLevel(5).label).toBe('Faible')
  expect(pollenLevel(30).label).toBe('Moyen')
  expect(pollenLevel(120).rank).toBe(4)
  expect(pollenLevel(900).label).toBe('Très élevé')
  expect(
    activePollens({ grass: 12, birch: 80, alder: 0, olive: null, ragweed: 0.4, mugwort: 3 })
  ).toEqual([
    { id: 'birch', value: 80 },
    { id: 'grass', value: 12 },
    { id: 'mugwort', value: 3 }
  ])
})
