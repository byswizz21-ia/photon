import { expect, test } from 'vitest'
import { change, convert, formatRate, parseInput, parsePair } from './currency'

const rates = { EUR: 1, USD: 1.1, JPY: 175, GBP: 0.85 }
const previous = { EUR: 1, USD: 1.0, JPY: 175, GBP: 0.85 }

test('devises : conversions via l’euro', () => {
  expect(convert(10, 'EUR', 'USD', rates)).toBeCloseTo(11)
  expect(convert(11, 'USD', 'EUR', rates)).toBeCloseTo(10)
  expect(convert(1.1, 'USD', 'JPY', rates)).toBeCloseTo(175)
  expect(convert(100, 'GBP', 'GBP', rates)).toBeCloseTo(100)
  expect(convert(1, 'EUR', 'XXX', rates)).toBeNull()
})

test('devises : variation depuis la veille', () => {
  expect(change('EUR', 'USD', rates, previous)).toBeCloseTo(10)
  expect(change('USD', 'EUR', rates, previous)).toBeCloseTo(-9.0909, 3)
  expect(change('EUR', 'JPY', rates, previous)).toBeCloseTo(0)
  expect(change('EUR', 'USD', rates, {})).toBeNull()
})

test('devises : paires, saisie et affichage', () => {
  expect(parsePair('EUR/USD')).toEqual(['EUR', 'USD'])
  expect(parsePair('EUR/EUR')).toBeNull()
  expect(parsePair('eur/usd')).toBeNull()
  expect(parsePair(3)).toBeNull()
  expect(parseInput('1 234,50')).toBe(1234.5)
  expect(parseInput('3 × 15')).toBe(45)
  expect(parseInput('-5')).toBeNull()
  expect(parseInput('abc')).toBeNull()
  expect(formatRate(1.0968)).toBe('1,0968')
  expect(formatRate(174.85)).toBe('174,85')
  expect(formatRate(1 / 174.85)).toBe('0,0057192')
})
