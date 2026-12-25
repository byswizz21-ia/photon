import { expect, test } from 'vitest'
import { capOrigin, checkKey, nowAndNext, parseJour, withChecks } from './journee'

const task = { id: 't1', title: 'Écrire le devis', done: false, important: true }
const jour = () => ({
  version: 1,
  date: '2026-12-22',
  blocks: [
    {
      id: 'b2',
      start: '14:00',
      end: '24:00',
      title: 'Libre',
      kind: 'free',
      text: 'Courses',
      tasks: []
    },
    {
      id: 'b1',
      start: '09:00',
      end: '12:00',
      title: 'Travail',
      kind: 'work',
      text: null,
      tasks: [{ ...task, start: '09:00', end: '09:30' }]
    }
  ],
  overflow: ['t2'],
  tasks: [
    { ...task, estimate_min: 30 },
    { ...task, id: 't2', estimate_min: null }
  ],
  habits: [{ id: 'h1', title: 'Lire', done: false, month_pct: 50, streak: 2 }],
  tasks_pct: null
})

test('réponse de Cap : valide, sections triées, champ inconnu retiré', () => {
  const day = parseJour({ ...jour(), nouveau: 1 })
  expect(day.blocks.map((b) => b.id)).toEqual(['b1', 'b2'])
  expect(day).not.toHaveProperty('nouveau')
  expect(day.habits[0]).toEqual({ id: 'h1', title: 'Lire', done: false, month_pct: 50, streak: 2 })
})

test('réponse de Cap : refusée au moindre champ invalide', () => {
  const [block] = jour().blocks
  for (const bad of [
    null,
    [],
    { error: 'non' },
    { ...jour(), version: 2 },
    { ...jour(), date: '22/12/2026' },
    { ...jour(), tasks: undefined },
    { ...jour(), overflow: [3] },
    { ...jour(), tasks_pct: '50' },
    { ...jour(), blocks: [{ ...block, start: '25:00' }] },
    { ...jour(), blocks: [{ ...block, kind: 'autre' }] },
    { ...jour(), habits: [{ id: 'h1', title: 'Lire', done: 'oui', month_pct: null, streak: 0 }] }
  ])
    expect(() => parseJour(bad)).toThrow()
})

test('adresse : https seulement, http sur cette machine', () => {
  expect(capOrigin(' mon-cap.example/ ')).toBe('https://mon-cap.example')
  expect(capOrigin('https://mon-cap.example/edt?x=1')).toBe('https://mon-cap.example')
  expect(capOrigin('http://localhost:8787')).toBe('http://localhost:8787')
  for (const bad of ['http://mon-cap.example', 'http://localhost.example', 'file:///c:/', '', 3])
    expect(capOrigin(bad)).toBeNull()
  expect(capOrigin('https://moi:secret@mon-cap.example')).toBeNull()
})

test('section en cours et suivante, fin exclue, minuit = 24:00', () => {
  const { blocks } = parseJour(jour())
  const at = (h: number, m = 0) => {
    const { current, elapsed, next } = nowAndNext(blocks, new Date(2026, 11, 22, h, m))
    return [current?.id, elapsed, next?.id]
  }
  expect(at(8)).toEqual([undefined, 0, 'b1'])
  expect(at(10, 30)).toEqual(['b1', 0.5, 'b2'])
  expect(at(12)).toEqual([undefined, 0, 'b2'])
  expect(at(23, 59)[0]).toBe('b2')
})

test('cases en attente : tâche changée partout, habitude à part', () => {
  const day = withChecks(parseJour(jour()), new Map([[checkKey('task', 't1'), true]]))
  expect(day.tasks.map((t) => t.done)).toEqual([true, false])
  expect(day.blocks[0]!.tasks[0]!.done).toBe(true)
  expect(day.habits[0]!.done).toBe(false)
})
