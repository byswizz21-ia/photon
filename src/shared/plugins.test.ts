import { expect, test } from 'vitest'
import { isPluginId, parsePluginManifest, parsePluginMessage, pluginData } from './plugins'

test('id de plugin : minuscules, chiffres et tirets', () => {
  expect(isPluginId('horloge-2')).toBe(true)
  for (const bad of ['Horloge', '-x', '', 'a/b', '..', 'a'.repeat(41), 3]) {
    expect(isPluginId(bad)).toBe(false)
  }
})

test('manifest : nom et version requis, taille par défaut et bornée', () => {
  expect(parsePluginManifest('demo', { name: ' Démo ', version: '1.0.0' })).toEqual({
    id: 'demo',
    name: 'Démo',
    description: '',
    version: '1.0.0',
    size: { w: 3, h: 2 }
  })
  expect(
    parsePluginManifest('demo', {
      name: 'D',
      version: '2',
      description: 'Une phrase.',
      size: { w: 13, h: 4 }
    })
  ).toMatchObject({ description: 'Une phrase.', size: { w: 3, h: 4 } })
  expect(parsePluginManifest('demo', { name: 'D' })).toBeNull()
  expect(parsePluginManifest('demo', { name: '', version: '1' })).toBeNull()
  expect(parsePluginManifest('demo', { name: 'D', version: 'v1<script>' })).toBeNull()
  expect(parsePluginManifest('demo', { name: 'x'.repeat(41), version: '1' })).toBeNull()
  expect(parsePluginManifest('Demo', { name: 'D', version: '1' })).toBeNull()
  expect(parsePluginManifest('demo', [])).toBeNull()
  expect(parsePluginManifest('demo', null)).toBeNull()
})

test('messages du plugin : seuls ready et save, réglages bornés', () => {
  expect(parsePluginMessage({ type: 'photon:ready' })).toEqual({ type: 'photon:ready' })
  expect(parsePluginMessage({ type: 'photon:save', data: { n: 1 } })).toEqual({
    type: 'photon:save',
    data: { n: 1 }
  })
  expect(parsePluginMessage({ type: 'photon:save', data: [1] })).toBeNull()
  expect(parsePluginMessage({ type: 'photon:save', data: { s: 'x'.repeat(40_000) } })).toBeNull()
  expect(parsePluginMessage({ type: 'photon:launch', path: 'calc.exe' })).toBeNull()
  expect(parsePluginMessage('photon:ready')).toBeNull()
  expect(parsePluginMessage(null)).toBeNull()
})

test('réglages du plugin : copie JSON, cycles refusés', () => {
  const cyclic: Record<string, unknown> = {}
  cyclic.self = cyclic
  expect(pluginData(cyclic)).toBeNull()
  const fn = pluginData({ a: 1, f: () => 1 })
  expect(fn).toEqual({ a: 1 })
})
