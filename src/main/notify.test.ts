import { expect, test, vi } from 'vitest'

vi.mock('electron', () => ({}))
vi.mock('./data', () => ({
  data: { settings: { notifications: { enabled: true, style: 'photon', sources: {} } } }
}))
vi.mock('./focus', () => ({ quietState: async () => null }))
vi.mock('./toast', () => ({ showToast: vi.fn() }))
vi.mock('./window', () => ({ isVisible: () => false, showWindow: vi.fn() }))

const { delivery, notify, setAnnouncer } = await import('./notify')
const { showToast } = await import('./toast')
const photon = { style: 'photon' } as const

test('delivery : cartes de Photon, Windows en plein écran ou Ne pas déranger', () => {
  expect(delivery(photon, null, false, false)).toBe('photon')
  expect(delivery(photon, 'fullscreen', false, false)).toBe('windows')
  expect(delivery(photon, 'fullscreen', false, true)).toBe('windows') // jeu : même un rappel
  expect(delivery(photon, 'dnd', false, false)).toBe('windows')
  expect(delivery(photon, 'dnd', false, true)).toBe('photon') // rappel : passe Ne pas déranger
})

test('delivery : Photon ouvert garde la carte, style Windows toujours Windows', () => {
  expect(delivery(photon, 'fullscreen', true, false)).toBe('photon')
  expect(delivery({ style: 'windows' }, null, true, true)).toBe('windows')
})

test('compagnon : annoncée, plus de carte ; un rappel garde sa carte ; refusée, chemin normal', async () => {
  const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
  const announcer = vi.fn(async () => true)
  setAnnouncer(announcer)
  notify('pomodoro', { title: 'Pause' })
  await flush()
  expect(announcer).toHaveBeenCalledTimes(1)
  expect(showToast).not.toHaveBeenCalled()
  notify('pomodoro', { title: 'Pause', sticky: true })
  await flush()
  expect(showToast).toHaveBeenCalledTimes(1)
  announcer.mockResolvedValue(false)
  notify('calendar', { title: 'Réunion' })
  await flush()
  expect(showToast).toHaveBeenCalledTimes(2)
  setAnnouncer(null)
})
