import { expect, test } from 'vitest'
import { fpsFromAges, parseAges, shouldShow, type Foreground } from './gamebar'
import { parseGameBar, parseSettings } from './model'

// Âges (ms) d'images régulières : la plus récente a `latest` ms, `count` images en tout.
const frames = (fps: number, count: number, latest = 0): number[] =>
  Array.from({ length: count }, (_, i) => latest + (i * 1000) / fps)

test('FPS : images régulières, retard de livraison sans effet', () => {
  expect(fpsFromAges(frames(60, 61))).toBeCloseTo(60, 5)
  expect(fpsFromAges(frames(144, 200, 900))).toBeCloseTo(144, 5) // tampons vidés ~1 s plus tard
  expect(fpsFromAges(frames(30, 20))).toBeCloseTo(30, 5)
})

test('FPS : seule la dernière seconde reçue compte', () => {
  const ages = [...frames(120, 121), ...frames(20, 20, 1100)] // 120 récent, 20 avant
  expect(fpsFromAges(ages)).toBeCloseTo(120, 5)
})

test('FPS : moins de deux images ou intervalle nul → inconnu', () => {
  expect(fpsFromAges([])).toBeNull()
  expect(fpsFromAges([12])).toBeNull()
  expect(fpsFromAges([5, 5])).toBeNull()
})

test('réponse de frames : nombres, off, erreur', () => {
  expect(parseAges('12.5 30 47.1')).toEqual([12.5, 30, 47.1])
  expect(parseAges('')).toEqual([])
  expect(parseAges('off')).toBeNull()
  expect(parseAges(null)).toBeNull()
  expect(parseAges('error boom')).toBeNull()
  expect(parseAges('1 x -3 2')).toEqual([1, 2])
})

const game: Foreground = { pid: 1, exe: 'valorant.exe', fullscreen: true }
const browser: Foreground = { pid: 2, exe: 'chrome.exe', fullscreen: false }

test('apparition : plein écran, apps choisies, choix manuel', () => {
  const full = { trigger: 'fullscreen' as const, apps: [] }
  expect(shouldShow(full, game, null)).toBe(true)
  expect(shouldShow(full, browser, null)).toBe(false)
  expect(shouldShow(full, null, null)).toBe(false)
  const apps = { trigger: 'apps' as const, apps: ['chrome.exe'] }
  expect(shouldShow(apps, browser, null)).toBe(true)
  expect(shouldShow(apps, game, null)).toBe(false) // plein écran mais pas dans la liste
  expect(shouldShow(full, game, false)).toBe(false) // cachée au raccourci
  expect(shouldShow(full, null, true)).toBe(true) // montrée au raccourci
})

test('réglages : désactivée par défaut, valeurs bornées, profils anciens', () => {
  expect(parseSettings({}).gameBar.enabled).toBe(false)
  const bar = parseGameBar({
    enabled: true,
    trigger: 'nope',
    apps: ['Jeu.EXE', 'bad', 'jeu.exe'],
    corner: 'middle',
    opacity: 5,
    scale: 0.1,
    items: ['fps', 'fps', 'inconnu', 'net'],
    background: false,
    shortcut: ''
  })
  expect(bar).toMatchObject({
    enabled: true,
    trigger: 'fullscreen',
    apps: ['jeu.exe'],
    corner: 'top-left',
    opacity: 1,
    scale: 0.8,
    items: ['fps', 'net'],
    background: false,
    shortcut: 'Alt+Shift+G'
  })
})
