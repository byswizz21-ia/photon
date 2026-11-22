import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ net: {} }))
vi.mock('./feeds', () => ({ backgroundFeed: () => ({ read: () => null }) }))
vi.mock('./notify', () => ({ notify: () => undefined }))

const { alertText, watchKey } = await import('./uptime')

test('sites : clé des réglages, adresses invalides ou en double écartées', () => {
  expect(watchKey({})).toBeNull()
  expect(watchKey({ sites: [{ url: 'ftp://x.fr' }] })).toBeNull()
  const key = watchKey({
    every: 15,
    sites: [
      { url: 'exemple.fr', alert: true },
      { url: 'https://exemple.fr/' },
      { url: 'http://nas.local' },
      'n’importe quoi'
    ]
  })
  expect(JSON.parse(key!)).toEqual({
    every: 15,
    sites: [
      ['https://exemple.fr/', true],
      ['http://nas.local/', false]
    ]
  })
  expect(JSON.parse(watchKey({ every: 7, sites: [{ url: 'a.fr' }] })!).every).toBe(5)
})

test('sites : textes des notifications', () => {
  const check = { at: 0, up: false, status: 503, ms: 120 }
  expect(alertText('https://exemple.fr/', { kind: 'down' }, check)).toEqual({
    title: 'exemple.fr ne répond plus',
    body: 'Code 503'
  })
  expect(alertText('https://exemple.fr/', { kind: 'down' }, { ...check, status: null }).body).toBe(
    'Aucune réponse'
  )
  expect(alertText('https://exemple.fr/', { kind: 'up', downFor: 75 * 60_000 }, check)).toEqual({
    title: 'exemple.fr est revenu',
    body: 'En panne pendant 1 h 15'
  })
})
