import { expect, test } from 'vitest'
import {
  fallbackName,
  groupByApp,
  isOwnApp,
  parseToast,
  relativeTime,
  type WinNotification
} from './winnotify'

test('toast moderne : titre, texte, attribution et logo', () => {
  const xml =
    '<toast launch="0|0|Default"> <visual> <binding template="ToastGeneric"> ' +
    '<text>Créer un jeu</text> <text>Franchement, t&apos;as pas à choisir &amp; voilà…</text> ' +
    '<text placement="attribution">claude.ai</text> ' +
    '<image placement="appLogoOverride" src="C:\\Users\\x\\logo.tmp" hint-crop="none"/> ' +
    '</binding> </visual> </toast>'
  expect(parseToast(xml)).toEqual({
    title: 'Créer un jeu',
    body: "Franchement, t'as pas à choisir & voilà…",
    attribution: 'claude.ai',
    image: 'C:\\Users\\x\\logo.tmp'
  })
})

test('ancien modèle ToastText02, entités numériques, plusieurs lignes', () => {
  const xml =
    '<toast><visual><binding template="ToastText02"><text id="1">Mise &#224; jour</text>' +
    '<text id="2">Ligne 1</text><text id="3">Ligne &#x32;</text><text id="4"></text>' +
    '</binding></visual></toast>'
  expect(parseToast(xml)).toEqual({
    title: 'Mise à jour',
    body: 'Ligne 1\nLigne 2',
    attribution: '',
    image: null
  })
})

test('premier binding seulement, première image sans logo, XML vide ou cassé', () => {
  const xml =
    "<toast><visual><binding template='ToastGeneric'><text>A</text><image src='hero.png'/>" +
    '</binding><binding template="TileWide"><text>B</text></binding></visual></toast>'
  expect(parseToast(xml)).toMatchObject({ title: 'A', body: '', image: 'hero.png' })
  expect(parseToast('')).toEqual({ title: '', body: '', attribution: '', image: null })
  expect(parseToast('<toast><visual><binding><text>sans fin')).toMatchObject({ title: '' })
  expect(parseToast('<binding><text><b>gras</b> &bogus; &#0;</text></binding>').title).toBe(
    'gras &bogus; &#0;'
  )
})

test('nom de secours tiré de l’AUMID', () => {
  expect(fallbackName('com.squirrel.Discord.Discord')).toBe('Discord')
  expect(fallbackName('OperaSoftware.OperaGXWebBrowser.1690151734')).toBe('OperaGXWebBrowser')
  expect(fallbackName('Microsoft.WindowsStore_8wekyb3d8bbwe!App')).toBe('WindowsStore')
  expect(fallbackName('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\notepad.exe')).toBe('notepad')
  expect(fallbackName('Windows.Defender.SecurityCenter')).toBe('SecurityCenter')
})

test('Photon ne relaie pas ses propres notifications', () => {
  expect(isOwnApp('electron.app.Photon')).toBe(true)
  expect(isOwnApp('fr.hugo.photon')).toBe(true)
  expect(isOwnApp('electron.app.Electron')).toBe(true)
  expect(isOwnApp('electron.app.NordPass')).toBe(false)
  expect(isOwnApp('com.squirrel.Discord.Discord')).toBe(false)
})

const item = (id: number, app: string, time: number): WinNotification => ({
  id,
  app,
  title: `n${id}`,
  body: '',
  attribution: '',
  time,
  image: null,
  removable: true
})

test('regroupement par app, la plus récente en haut, apps masquées retirées', () => {
  const items = [item(1, 'discord', 10), item(2, 'mail', 30), item(3, 'discord', 20)]
  expect(groupByApp(items)).toEqual([
    { app: 'mail', items: [items[1]] },
    { app: 'discord', items: [items[2], items[0]] }
  ])
  expect(groupByApp(items, ['mail']).map((g) => g.app)).toEqual(['discord'])
  expect(groupByApp([])).toEqual([])
})

test('heure relative', () => {
  const now = 10 * 86_400_000
  expect(relativeTime(now - 20_000, now)).toBe('à l’instant')
  expect(relativeTime(now - 5 * 60_000, now)).toBe('il y a 5 min')
  expect(relativeTime(now - 3 * 3_600_000, now)).toBe('il y a 3 h')
  expect(relativeTime(now - 30 * 3_600_000, now)).toBe('hier')
  expect(relativeTime(now - 4 * 86_400_000, now)).toBe('il y a 4 j')
})
