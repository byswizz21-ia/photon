import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ net: {} }))
vi.mock('./feeds', () => ({ backgroundFeed: () => ({ read: () => null }), FeedError: Error }))
vi.mock('./weather', () => ({ locate: () => null, weatherCity: () => null }))

const { parseAir } = await import('./airquality')

test('air : mesure à l’heure locale de la ville, champs absents à null', () => {
  const air = parseAir(
    {
      utc_offset_seconds: 3600,
      current: { time: '2026-11-19T13:00', european_aqi: 26, pm2_5: 2.7, grass_pollen: 4 }
    },
    'Dijon'
  )
  expect(air.time).toBe(Date.parse('2026-11-19T12:00Z'))
  expect(air.aqi).toBe(26)
  expect(air.pm25).toBe(2.7)
  expect(air.pm10).toBeNull()
  expect(air.pollens['grass']).toBe(4)
  expect(air.pollens['birch']).toBeNull()
  expect(air.place).toBe('Dijon')
})
