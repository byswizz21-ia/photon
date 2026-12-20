import { expect, test } from 'vitest'
import { activityMs, islandRule, parseActivity } from './island'
import { defaultHud } from './hud'
import { defaultIsland, parseSettings } from './model'

const settings = {
  fullscreen: 'hide' as const,
  apps: { 'obs64.exe': 'hide' as const, 'chrome.exe': 'show' as const, 'zoom.exe': 'dot' as const }
}

test('règle par écran : forçage de la fenêtre active, puis plein écran, sinon affiché', () => {
  expect(islandRule(settings, undefined, undefined)).toBe('show')
  expect(islandRule(settings, undefined, 'code.exe')).toBe('show')
  expect(islandRule(settings, undefined, 'obs64.exe')).toBe('hide') // forcé sans plein écran
  expect(islandRule(settings, 'game.exe', undefined)).toBe('hide')
  expect(islandRule(settings, '', undefined)).toBe('hide') // exe illisible (anti-triche)
  expect(islandRule(settings, 'chrome.exe', undefined)).toBe('show') // exception
  expect(islandRule(settings, 'zoom.exe', undefined)).toBe('dot')
  expect(islandRule({ ...settings, fullscreen: 'dot' }, 'game.exe', 'game.exe')).toBe('dot')
  expect(islandRule(settings, 'game.exe', 'chrome.exe')).toBe('show') // active prioritaire
})

test('activité bornée', () => {
  expect(parseActivity(null, 'a')).toBeNull()
  expect(parseActivity({ kind: 'x', title: '  ' }, 'a')).toBeNull()
  expect(
    parseActivity({ kind: 'volume', title: 'Volume', progress: 1.4, icon: '🔊' }, 'a')
  ).toEqual({ id: 'a', kind: 'volume', title: 'Volume', body: '', icon: '🔊', progress: 1 })
  const shown = parseActivity(
    { kind: 'k', title: 'T'.repeat(500), id: 'mic', icon: 'https://x/y.png', progress: NaN },
    'a'
  )
  expect(shown).toMatchObject({ id: 'mic', icon: '', progress: null })
  expect(shown?.title.length).toBe(120)
  expect(activityMs(undefined)).toBe(4000)
  expect(activityMs(10)).toBe(1000)
  expect(activityMs(1e9)).toBe(60_000)
})

test('réglages de l’îlot : désactivé par défaut, valeurs bornées, exes en minuscules', () => {
  expect(parseSettings({}).island).toEqual(defaultIsland())
  const island = parseSettings({
    island: {
      enabled: true,
      shape: 'notch',
      screen: 'all',
      offset: 999,
      show: { music: false },
      fullscreen: 'nope',
      apps: {
        'Game.EXE': 'dot',
        'osu!.exe': 'show',
        'bad name': 'hide',
        'C:\\x\\y.exe': 'hide',
        'x.exe': 'nope'
      }
    }
  }).island
  expect(island).toMatchObject({
    enabled: true,
    shape: 'notch',
    screen: 'all',
    offset: 200,
    show: { clock: true, music: false, timer: true },
    fullscreen: 'hide',
    apps: { 'game.exe': 'dot', 'osu!.exe': 'show' },
    hud: defaultHud(),
    // --- actions ---
    image: '',
    cover: true,
    lyrics: 'auto'
  })
})
