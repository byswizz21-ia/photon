import { expect, test } from 'vitest'
import { islandLyricsOn, lyricAt, lyricsPosition, steadyLyrics } from './islandLyrics'
import { parseSettings } from './model'

const lines = [
  { time: 5, text: 'un' },
  { time: 9.5, text: 'deux' },
  { time: 14, text: 'trois' }
]

test('ligne en cours : rien pendant l’intro, puis la dernière ligne commencée', () => {
  expect(lyricAt(lines, 0)).toBe('')
  expect(lyricAt(lines, 5)).toBe('un')
  expect(lyricAt(lines, 9.4)).toBe('un')
  expect(lyricAt(lines, 10)).toBe('deux')
  expect(lyricAt(lines, 300)).toBe('trois')
  expect(lyricAt([], 10)).toBe('')
})

test('position : avance avec l’horloge pendant la lecture, figée en pause', () => {
  expect(lyricsPosition({ time: 10, at: 1_000 }, 3_500)).toBe(12.5)
  expect(lyricsPosition({ time: 10, at: 1_000 }, 500)).toBe(10) // horloge en retard : pas de recul
  expect(lyricsPosition({ time: 10, at: 0 }, 99_000)).toBe(10)
})

test('relecture : rien de neuf tant que l’horloge tombe juste', () => {
  const sent = { lines, time: 10, at: 1000 }
  const read = (time: number, at = 3000) => steadyLyrics(sent, { lines, time, at }, 3000)
  expect(read(12.1)).toBe(sent)
  expect(read(40)).not.toBe(sent) // avance rapide
  expect(read(12, 0)).not.toBe(sent) // pause
  expect(steadyLyrics(sent, { lines: [...lines], time: 12, at: 3000 }, 3000)).not.toBe(sent)
  expect(steadyLyrics(null, sent, 3000)).toBe(sent)
})

test('paroles : coupées, activées, ou comme les widgets du service qui joue', () => {
  const spotify = (settings: Record<string, unknown>) => ({ type: 'spotify', settings })
  expect(islandLyricsOn('off', 'spotify', [spotify({ lyrics: 'on' })])).toBe(false)
  expect(islandLyricsOn('on', null, [])).toBe(true)
  expect(islandLyricsOn('auto', 'spotify', [])).toBe(false)
  expect(islandLyricsOn('auto', null, [spotify({ lyrics: 'on' })])).toBe(false)
  expect(islandLyricsOn('auto', 'spotify', [spotify({ lyrics: 'on' })])).toBe(true)
  // Design « Adapté » de Spotify sans réglage touché : paroles déjà montrées.
  expect(islandLyricsOn('auto', 'spotify', [spotify({ lyrics: 'auto', design: 'custom' })])).toBe(
    true
  )
  expect(islandLyricsOn('auto', 'spotify', [spotify({ lyrics: 'off', design: 'custom' })])).toBe(
    false
  )
  expect(
    islandLyricsOn('auto', 'deezer', [{ type: 'deezer', settings: { design: 'custom' } }])
  ).toBe(false)
  expect(islandLyricsOn('auto', 'deezer', [spotify({ lyrics: 'on' })])).toBe(false)
  // Lecteur dans la barre ou le dock : l'îlot porte les paroles, sauf paroles coupées.
  const inBar = { order: 0, width: 230 }
  expect(islandLyricsOn('auto', 'deezer', [{ type: 'deezer', settings: {}, bar: inBar }])).toBe(
    true
  )
  expect(
    islandLyricsOn('auto', 'deezer', [{ type: 'deezer', settings: { lyrics: 'off' }, bar: inBar }])
  ).toBe(false)
})

test('réglages musique de l’îlot : teinte activée, paroles « auto » par défaut', () => {
  expect(parseSettings({}).island).toMatchObject({ cover: true, lyrics: 'auto' })
  expect(parseSettings({ island: { cover: false, lyrics: 'on' } }).island).toMatchObject({
    cover: false,
    lyrics: 'on'
  })
  expect(parseSettings({ island: { cover: 'non', lyrics: 'oui' } }).island).toMatchObject({
    cover: true,
    lyrics: 'auto'
  })
})
