import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ net: {} }))
vi.mock('./feeds', () => ({ backgroundFeed: () => ({ read: () => null }) }))

const { parseSeries } = await import('./currency')

test('devises : deux derniers jours de la série, euro ajouté, valeurs abîmées ignorées', () => {
  const rates = parseSeries({
    base: 'EUR',
    rates: {
      '2026-11-18': { USD: 1.0968, JPY: 174.85, bad: 3, GBP: -1 },
      '2026-11-14': { USD: 1.09 },
      '2026-11-17': { USD: 1.1, JPY: 'x' }
    }
  })
  expect(rates).toEqual({
    date: '2026-11-18',
    rates: { EUR: 1, USD: 1.0968, JPY: 174.85 },
    previous: { EUR: 1, USD: 1.1 }
  })
  expect(() => parseSeries({ rates: {} })).toThrow()
})
