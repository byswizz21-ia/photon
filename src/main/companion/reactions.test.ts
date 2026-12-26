import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ powerMonitor: { on: vi.fn() } }))
vi.mock('../clipboard', () => ({ onClipImage: vi.fn() }))
vi.mock('./brain', () => ({ bubbleOpen: () => false }))
vi.mock('./window', () => ({ bodyShown: () => true, sendBodyLayer: vi.fn() }))
const { checkedIn } = await import('./reactions')

const todo = (...done: boolean[]): unknown => ({
  tasks: done.map((d, i) => ({ id: String(i), text: 't', done: d }))
})

it('to-do : cochée, toutes cochées, décochée, ajoutée ou supprimée', () => {
  expect(checkedIn('todo', todo(false, false), todo(true, false))).toBe('happy')
  expect(checkedIn('todo-perso', todo(true, false), todo(true, true))).toBe('cheer')
  expect(checkedIn('todo', todo(true, false), todo(false, false))).toBeNull()
  expect(checkedIn('todo', todo(true), todo(true, false))).toBeNull()
  expect(checkedIn('todo', todo(true, false), todo(true))).toBeNull()
  expect(checkedIn('todo', null, 'abîmé')).toBeNull()
})

it('habitudes : un jour coché en plus, sinon rien', () => {
  const days = (...d: string[]): unknown => ({ habits: [{ id: 'a', name: 'Sport', days: d }] })
  expect(checkedIn('habits', days(), days('2026-12-26'))).toBe('cheer')
  expect(checkedIn('habits', days('2026-12-26'), days())).toBeNull()
  expect(checkedIn('notes', days(), days('2026-12-26'))).toBeNull()
})
