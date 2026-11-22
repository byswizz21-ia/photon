import { expect, test } from 'vitest'
import { dayLength, fullMoonAt, moonIllumination, nextFullMoon, phaseName, sunDay } from './astro'

// Références : USNO (aa.usno.navy.mil), heures UTC arrondies à la minute. Tolérance ±2 min.
const MIN = 60_000
const near = (actual: number | null, iso: string): void => {
  expect(actual).not.toBeNull()
  expect(Math.abs((actual as number) - Date.parse(iso))).toBeLessThanOrEqual(2 * MIN)
}
// Midi solaire approché d'un jour local : le jour qu'on veut, quelle que soit la longitude.
const noonOf = (date: string, lng: number): number =>
  Date.parse(`${date}T12:00:00Z`) - (lng / 15) * 3_600_000

test('soleil : lever, coucher, passage au méridien (USNO)', () => {
  const paris = sunDay(noonOf('2026-06-21', 2.3522), 48.8566, 2.3522)
  near(paris.rise, '2026-06-21T03:47Z')
  near(paris.noon, '2026-06-21T11:52Z')
  near(paris.set, '2026-06-21T19:58Z')

  const winter = sunDay(noonOf('2026-12-21', 2.3522), 48.8566, 2.3522)
  near(winter.rise, '2026-12-21T07:41Z')
  near(winter.set, '2026-12-21T15:56Z')

  const dijon = sunDay(noonOf('2026-11-19', 5.0415), 47.322, 5.0415)
  near(dijon.rise, '2026-11-19T06:50Z')
  near(dijon.set, '2026-11-19T16:00Z')

  const newYork = sunDay(noonOf('2026-07-04', -74.006), 40.7128, -74.006)
  near(newYork.rise, '2026-07-04T09:30Z')
  near(newYork.set, '2026-07-05T00:31Z')

  const sydney = sunDay(noonOf('2026-03-20', 151.2093), -33.8688, 151.2093)
  near(sydney.noon, '2026-03-20T02:03Z')
  near(sydney.set, '2026-03-20T08:07Z')

  const reykjavik = sunDay(noonOf('2026-01-15', -21.9426), 64.1466, -21.9426)
  near(reykjavik.rise, '2026-01-15T10:55Z')
  near(reykjavik.set, '2026-01-15T16:20Z')
})

test('soleil : heure dorée et jours polaires', () => {
  const day = sunDay(noonOf('2026-06-21', 2.3522), 48.8566, 2.3522)
  expect(day.goldenEvening! < day.set!).toBe(true)
  expect(day.goldenMorningEnd! > day.rise!).toBe(true)
  expect(dayLength(day) / 3_600_000).toBeCloseTo(16.18, 1)

  const tromsoSummer = sunDay(noonOf('2026-06-21', 18.96), 69.65, 18.96)
  expect(tromsoSummer.polar).toBe('day')
  expect(dayLength(tromsoSummer)).toBe(86_400_000)
  const tromsoWinter = sunDay(noonOf('2026-12-21', 18.96), 69.65, 18.96)
  expect(tromsoWinter.polar).toBe('night')
  expect(dayLength(tromsoWinter)).toBe(0)
})

test('lune : pleines lunes (USNO) et illumination', () => {
  near(nextFullMoon(Date.parse('2026-01-01T00:00Z')), '2026-01-03T10:03Z')
  near(nextFullMoon(Date.parse('2026-01-04T00:00Z')), '2026-02-01T22:09Z')
  near(nextFullMoon(Date.parse('2026-02-15T00:00Z')), '2026-03-03T11:38Z')
  near(nextFullMoon(Date.parse('2026-10-01T00:00Z')), '2026-10-26T04:12Z')
  near(nextFullMoon(Date.parse('2026-11-19T12:00Z')), '2026-11-24T14:53Z')
  near(nextFullMoon(Date.parse('2026-11-24T15:00Z')), '2026-12-24T01:28Z')
  expect(fullMoonAt(0)).toBeLessThan(Date.parse('2000-01-22T00:00Z'))

  // USNO : 70 % le 19/11/2026 (gibbeuse croissante), 3 % le 20/03/2026.
  const nov = moonIllumination(Date.parse('2026-11-19T00:00Z'))
  expect(nov.fraction).toBeCloseTo(0.7, 1)
  expect(phaseName(nov.phase)).toBe('Gibbeuse croissante')
  const full = moonIllumination(Date.parse('2026-11-24T14:53Z'))
  expect(full.fraction).toBeGreaterThan(0.99)
  expect(phaseName(full.phase)).toBe('Pleine lune')
  expect(phaseName(moonIllumination(Date.parse('2026-01-18T19:52Z')).phase)).toBe('Nouvelle lune')
  expect(phaseName(moonIllumination(Date.parse('2026-01-26T04:47Z')).phase)).toBe(
    'Premier quartier'
  )
})
