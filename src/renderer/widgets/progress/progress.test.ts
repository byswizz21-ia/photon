import { expect, test } from 'vitest'
import { customSpan, isoWeek, leftLabel, parseDay, ratio, spanOf } from './progress'

const at = (y: number, m: number, d: number, h = 0, min = 0): Date => new Date(y, m - 1, d, h, min)

test('progression : jour, semaine du lundi, mois, année', () => {
  const now = at(2026, 11, 19, 18) // jeudi 19 novembre 2026, 18 h
  expect(ratio(spanOf('day', now), now.getTime())).toBeCloseTo(0.75)
  // Lundi 16 → lundi 23 : 3 jours et 18 h écoulés sur 7.
  expect(ratio(spanOf('week', now), now.getTime())).toBeCloseTo((3 * 24 + 18) / (7 * 24))
  expect(spanOf('week', at(2026, 11, 22, 23)).start).toBe(at(2026, 11, 16).getTime()) // dimanche
  expect(spanOf('week', at(2026, 11, 23)).start).toBe(at(2026, 11, 23).getTime()) // lundi
  expect(ratio(spanOf('month', now), now.getTime())).toBeCloseTo((18 * 24 + 18) / (30 * 24))
  expect(spanOf('month', at(2026, 12, 31)).end).toBe(at(2027, 1, 1).getTime())
  expect(ratio(spanOf('year', at(2026, 1, 1)), at(2026, 1, 1).getTime())).toBe(0)
  expect(ratio(spanOf('year', at(2028, 7, 1)), at(2028, 7, 1).getTime())).toBeCloseTo(182 / 366)
})

test('progression : jusqu’à une date, fin incluse', () => {
  const span = customSpan('2026-11-01', '2026-11-10')
  expect(span).toEqual({ start: at(2026, 11, 1).getTime(), end: at(2026, 11, 11).getTime() })
  expect(ratio(span!, at(2026, 11, 6).getTime())).toBeCloseTo(0.5)
  expect(ratio(span!, at(2027, 1, 1).getTime())).toBe(1)
  expect(ratio(span!, at(2026, 1, 1).getTime())).toBe(0)
  expect(customSpan('2026-11-10', '2026-11-01')).toBeNull()
  expect(customSpan('', '2026-11-01')).toBeNull()
  expect(parseDay('2026-02-30')).toBeNull()
})

test('progression : temps restant et semaine ISO', () => {
  expect(leftLabel(0)).toBe('terminé')
  expect(leftLabel(30_000)).toBe('1 min')
  expect(leftLabel(9 * 3_600_000 + 5 * 60_000)).toBe('9 h 05')
  expect(leftLabel(3 * 86_400_000 + 4 * 3_600_000)).toBe('3 j 4 h')
  expect(leftLabel(120 * 86_400_000)).toBe('120 j')
  expect(isoWeek(at(2026, 11, 19))).toBe(47)
  expect(isoWeek(at(2027, 1, 1))).toBe(53) // vendredi : semaine 53 de 2026
  expect(isoWeek(at(2025, 12, 29))).toBe(1) // lundi : semaine 1 de 2026
})
