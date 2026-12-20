import { expect, test, vi } from 'vitest'
import type { Bounds } from '../shared/model'

vi.mock('electron', () => ({ screen: {} }))
const { parseWindowList } = await import('./windows')

// Écran à 150 % : pixels physiques / 1,5.
const toDip = (r: Bounds): Bounds => ({
  x: r.x / 1.5,
  y: r.y / 1.5,
  width: r.width / 1.5,
  height: r.height / 1.5
})
const same = (r: Bounds): Bounds => r

const monitor = { x: 0, y: 0, width: 1920, height: 1080 }
const work = { x: 0, y: 0, width: 1920, height: 1032 }
const win = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  handle: '1234',
  pid: 42,
  title: 'Sans titre – Bloc-notes',
  class: 'Notepad',
  x: 150,
  y: 300,
  width: 600,
  height: 450,
  minimized: false,
  maximized: false,
  monitor,
  work,
  ...extra
})
const raw = (windows: unknown[], foreground: unknown = '1234'): string =>
  JSON.stringify({ foreground, windows })

test('réponse de list → fenêtres en pixels Electron', () => {
  expect(parseWindowList(raw([win()]), toDip)).toEqual({
    foreground: '1234',
    windows: [
      {
        handle: '1234',
        pid: 42,
        title: 'Sans titre – Bloc-notes',
        className: 'Notepad',
        rect: { x: 100, y: 200, width: 400, height: 300 },
        minimized: false,
        maximized: false,
        monitor: { x: 0, y: 0, width: 1280, height: 720 },
        work: { x: 0, y: 0, width: 1280, height: 688 }
      }
    ]
  })
})

test('ordre gardé, réduite et agrandie gardées, fenêtre active absente → null', () => {
  const list = parseWindowList(
    raw(
      [
        win({ handle: '1' }),
        win({ handle: '2', minimized: true }),
        win({ handle: '3', maximized: true })
      ],
      null
    ),
    same
  )
  expect(list?.foreground).toBeNull()
  expect(list?.windows.map((w) => [w.handle, w.minimized, w.maximized])).toEqual([
    ['1', false, false],
    ['2', true, false],
    ['3', false, true]
  ])
})

test('outil absent, erreur ou JSON illisible → null', () => {
  expect(parseWindowList(null, same)).toBeNull()
  expect(parseWindowList('{"error":"commande inconnue"}', same)).toBeNull()
  expect(parseWindowList('{"foreground":"1","windows":[', same)).toBeNull()
  expect(parseWindowList('[]', same)).toBeNull()
  expect(parseWindowList('null', same)).toBeNull()
})

test('fenêtre mal formée ignorée, les autres restent', () => {
  const bad = [
    'oups',
    null,
    win({ handle: 12 }),
    win({ handle: '' }),
    win({ pid: '42' }),
    win({ x: 'gauche' }),
    win({ width: 0 }),
    win({ height: -5 }),
    win({ minimized: 'non' }),
    win({ maximized: undefined }),
    win({ monitor: null }),
    win({ work: { x: 0, y: 0, width: 1920 } })
  ]
  const list = parseWindowList(raw([...bad, win({ handle: 'ok' })]), same)
  expect(list?.windows.map((w) => w.handle)).toEqual(['ok'])
})

test('titre ou classe manquants → texte vide ; fenêtre active mal typée → null', () => {
  const list = parseWindowList(raw([win({ title: undefined, class: 3 })], 1234), same)
  expect(list?.foreground).toBeNull()
  expect(list?.windows[0]).toMatchObject({ title: '', className: '' })
})
