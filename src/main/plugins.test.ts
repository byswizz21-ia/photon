import { resolve } from 'node:path'
import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, protocol: {}, shell: {} }))
vi.mock('./data', () => ({ data: { settings: { plugins: true } } }))
const { pluginPath } = await import('./plugins')

const root = resolve('plugins-root')
const at = (url: string): string | null => pluginPath(root, url)

test('fichier du plugin : dans son dossier, index.html par défaut', () => {
  expect(at('photon-plugin://horloge/')).toBe(resolve(root, 'horloge', 'index.html'))
  expect(at('photon-plugin://horloge/js/app.js')).toBe(resolve(root, 'horloge', 'js', 'app.js'))
  expect(at('photon-plugin://horloge/mon%20image.png')).toBe(
    resolve(root, 'horloge', 'mon image.png')
  )
})

test('« .. » de l’adresse : résolu par l’URL, reste dans le dossier du plugin', () => {
  for (const url of [
    'photon-plugin://horloge/../autre/index.html',
    'photon-plugin://horloge/%2e%2e/autre/index.html'
  ]) {
    expect(at(url)).toBe(resolve(root, 'horloge', 'autre', 'index.html'))
  }
})

test('remontée de dossier et chemins piégés refusés', () => {
  for (const url of [
    'photon-plugin://horloge/%2e%2e%2fautre%2findex.html',
    'photon-plugin://horloge/..%5c..%5cdata%5csettings.json',
    'photon-plugin://horloge/C:%5cWindows%5cwin.ini',
    'photon-plugin://horloge/index.html:flux.js',
    'photon-plugin://horloge/.cache.js',
    'photon-plugin://horloge/a%00.js',
    'photon-plugin://horloge/%E0.js'
  ]) {
    expect(at(url), url).toBeNull()
  }
})

test('id, schéma et extension contrôlés', () => {
  expect(at('photon-plugin://../index.html')).toBeNull()
  expect(at('photon-plugin://-x/index.html')).toBeNull()
  expect(at('photon://horloge/index.html')).toBeNull()
  expect(at('photon-plugin://horloge/app.exe')).toBeNull()
  expect(at('photon-plugin://horloge/manifest')).toBeNull()
  expect(at('pas une adresse')).toBeNull()
})
