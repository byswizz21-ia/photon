import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }))
vi.mock('./native', () => ({ nativeTool: () => ({ send: vi.fn(), start: vi.fn() }) }))

const { parseQuick, quickOpen } = await import('./quick')

test('réponse de l’outil natif : valeurs inconnues à null, erreur ou JSON abîmé : null', () => {
  expect(
    parseQuick('{"wifi":"on","bluetooth":"none","night":true,"power":"eco","saver":null}')
  ).toEqual({ wifi: 'on', bluetooth: 'none', night: true, power: 'eco', saver: null })
  expect(parseQuick('{"wifi":"maybe","power":"turbo","night":"oui"}')).toEqual({
    wifi: null,
    bluetooth: null,
    night: null,
    power: null,
    saver: null
  })
  expect(parseQuick('{"error":"TimeoutException"}')).toBeNull()
  expect(parseQuick('{"wifi":')).toBeNull()
  expect(parseQuick(null)).toBeNull()
})

test('seules les pages prévues des Paramètres s’ouvrent', () => {
  expect(quickOpen('night')).toBe(true)
  expect(quickOpen('ms-settings:windowsupdate')).toBe(false)
  expect(quickOpen('toString')).toBe(false)
})
