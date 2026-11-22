import { expect, test } from 'vitest'
import { freshState, nextState, siteName, siteUrl, type SiteState } from './uptime'

test('sites : adresses http(s) seulement, sans identifiants', () => {
  expect(siteUrl('exemple.fr')).toBe('https://exemple.fr/')
  expect(siteUrl(' http://192.168.1.10:8123/api ')).toBe('http://192.168.1.10:8123/api')
  expect(siteUrl('HTTPS://Exemple.fr/a?b=1')).toBe('https://exemple.fr/a?b=1')
  expect(siteUrl('ftp://exemple.fr')).toBeNull()
  expect(siteUrl('javascript:alert(1)')).toBeNull()
  expect(siteUrl('file:///C:/Windows')).toBeNull()
  expect(siteUrl('https://moi:secret@exemple.fr')).toBeNull()
  expect(siteUrl('')).toBeNull()
  expect(siteUrl(42)).toBeNull()
  expect(siteName('https://www.exemple.fr/')).toBe('exemple.fr')
})

// Suite de tests (true = répond) → alertes émises, minute par minute.
function run(results: boolean[], start: SiteState = freshState(0)): string[] {
  let state = start
  const alerts: string[] = []
  results.forEach((ok, i) => {
    const next = nextState(state, ok, i * 60_000)
    state = next.state
    if (next.alert)
      alerts.push(
        next.alert.kind === 'up' ? `up@${i}:${next.alert.downFor / 60_000}min` : `down@${i}`
      )
  })
  return alerts
}

test('alertes : panne confirmée au 2e échec, retour avec sa durée', () => {
  expect(run([true, true, false, false, false, true])).toEqual(['down@3', 'up@5:3min'])
})

test('alertes : un raté isolé ne fait rien', () => {
  expect(run([true, false, true, false, true])).toEqual([])
})

test('alertes : déjà en panne à l’ajout, pas d’alerte de panne, mais le retour oui', () => {
  expect(run([false])).toEqual([])
  expect(run([false, false, false, true])).toEqual(['up@3:3min'])
})

test('alertes : une seule alerte par panne', () => {
  expect(run([true, false, false, false, false, false])).toEqual(['down@2'])
})
