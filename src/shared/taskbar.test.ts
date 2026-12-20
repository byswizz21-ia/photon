import { expect, test } from 'vitest'
import {
  groupApps,
  isTaskbarWindow,
  parseTaskbar,
  parseTrayList,
  parseWindowList,
  workAreaWith,
  type RawWindow
} from './taskbar'

const win = (h: number, e: string, more: Partial<RawWindow> = {}): RawWindow => ({
  h,
  t: `Fenêtre ${h}`,
  c: 'Chrome_WidgetWin_1',
  x: 0,
  o: false,
  k: false,
  p: 100 + h,
  e,
  n: '',
  ...more
})

test('réglage : coupé par défaut, épinglées locales .exe/.lnk sans doublon', () => {
  expect(parseTaskbar(undefined)).toEqual({ replace: false, pinned: [] })
  expect(parseTaskbar({ replace: 'oui' }).replace).toBe(false)
  const parsed = parseTaskbar({
    replace: true,
    pinned: [
      'C:\\Program Files\\App\\app.exe',
      'c:\\program files\\app\\APP.EXE', // doublon
      'C:\\Users\\h\\Raccourci.lnk',
      '\\\\serveur\\partage\\x.exe', // réseau
      'app.exe', // relatif
      'C:\\x\\script.bat',
      42
    ]
  })
  expect(parsed).toEqual({
    replace: true,
    pinned: ['C:\\Program Files\\App\\app.exe', 'C:\\Users\\h\\Raccourci.lnk']
  })
})

test('fenêtres retenues comme la barre de Windows', () => {
  expect(isTaskbarWindow(win(1, 'a.exe'), 1)).toBe(true)
  expect(isTaskbarWindow(win(1, 'a.exe', { p: 7 }), 7)).toBe(false) // Photon
  expect(isTaskbarWindow(win(1, 'a.exe', { k: true }), 1)).toBe(false) // masquée
  expect(isTaskbarWindow(win(1, 'a.exe', { t: '' }), 1)).toBe(false)
  expect(isTaskbarWindow(win(1, 'a.exe', { c: 'Progman' }), 1)).toBe(false)
  expect(isTaskbarWindow(win(1, 'a.exe', { x: 0x80 }), 1)).toBe(false) // outil
  expect(isTaskbarWindow(win(1, 'a.exe', { x: 0x8000000 }), 1)).toBe(false) // sans activation
  expect(isTaskbarWindow(win(1, 'a.exe', { o: true }), 1)).toBe(false) // boîte de dialogue
  expect(isTaskbarWindow(win(1, 'a.exe', { o: true, x: 0x40000 | 0x80 }), 1)).toBe(true) // app
})

test('liste de l’outil natif lue prudemment', () => {
  expect(parseWindowList(null)).toBeNull()
  expect(parseWindowList('null')).toBeNull()
  expect(parseWindowList('{oops')).toBeNull()
  expect(parseWindowList('{"fg":5,"windows":[{"h":5},{"h":0}]}')).toEqual({
    fg: 5,
    windows: [{ h: 5 }]
  })
})

test('épinglées d’abord, apps ouvertes dans leur ordre d’apparition, regroupées par exe', () => {
  const pinned = [
    { path: 'C:\\P\\Code.lnk', exe: 'C:\\Code\\code.exe' },
    { path: 'C:\\Store.lnk', exe: '' }
  ]
  const list = {
    fg: 3,
    windows: [
      win(3, 'C:\\Chrome\\chrome.exe', { n: 'Google Chrome' }),
      win(4, 'C:\\Code\\Code.exe'),
      win(5, 'C:\\Discord\\discord.exe'),
      win(6, 'C:\\Chrome\\chrome.exe'),
      win(7, 'C:\\Outil\\outil.exe', { x: 0x80 })
    ]
  }
  const first = groupApps(list, pinned, 1, ['c:\\discord\\discord.exe'])
  expect(first.apps.map((a) => [a.id, a.name, a.pinned, a.active, a.windows.length])).toEqual([
    ['c:\\code\\code.exe', 'Code', true, false, 1],
    ['c:\\store.lnk', 'Store', true, false, 0],
    ['c:\\discord\\discord.exe', 'discord', false, false, 1],
    ['c:\\chrome\\chrome.exe', 'Google Chrome', false, true, 2]
  ])
  expect(first.apps[0]?.path).toBe('C:\\P\\Code.lnk') // lancement par le raccourci épinglé
  expect(first.apps[3]?.windows.map((w) => w.hwnd)).toEqual([3, 6])
  // Discord fermé puis rouvert : il repasse en dernier, Chrome ne bouge pas.
  const closed = groupApps(
    { fg: 0, windows: [win(3, 'C:\\Chrome\\chrome.exe')] },
    [],
    1,
    first.order
  )
  expect(closed.order).toEqual(['c:\\chrome\\chrome.exe'])
  const reopened = groupApps(list, [], 1, closed.order)
  expect(reopened.order).toEqual([
    'c:\\chrome\\chrome.exe',
    'c:\\code\\code.exe',
    'c:\\discord\\discord.exe'
  ])
})

test('zone de travail : écran moins les barres collées au bord haut ou bas', () => {
  const monitor = { x: 1920, y: -204, width: 2560, height: 1440 }
  expect(workAreaWith(monitor, [])).toEqual(monitor)
  const top = { x: 1920, y: -204, width: 2560, height: 84 }
  expect(workAreaWith(monitor, [top])).toEqual({ x: 1920, y: -120, width: 2560, height: 1356 })
  const bottom = { x: 2000, y: 1152, width: 1000, height: 84 }
  expect(workAreaWith(monitor, [bottom])).toEqual({ ...monitor, height: 1356 })
  expect(workAreaWith(monitor, [top, bottom]).height).toBe(1272)
  // Barre d'un autre écran, barre qui flotte au milieu, barre absurde : rien.
  expect(workAreaWith(monitor, [{ x: 0, y: 0, width: 1920, height: 56 }])).toEqual(monitor)
  expect(workAreaWith(monitor, [{ x: 2000, y: 400, width: 500, height: 56 }])).toEqual(monitor)
  expect(workAreaWith(monitor, [{ x: 1920, y: -204, width: 2560, height: 1000 }])).toEqual(monitor)
})

test('zone de notification : garde les icônes visibles et bien formées', () => {
  const ok = {
    id: 'a',
    tip: 'Lightshot',
    icon: '',
    hidden: false,
    owner: 42,
    uid: 1,
    cb: 1024,
    v: 4
  }
  const raw = JSON.stringify([
    ok,
    { ...ok, id: 'b', hidden: true },
    { ...ok, id: 'c', uid: -1 },
    { ...ok, id: 'd', cb: '1' },
    null
  ])
  expect(parseTrayList(raw)).toEqual([ok])
  expect(parseTrayList('null')).toBeNull()
  expect(parseTrayList('{')).toBeNull()
})
