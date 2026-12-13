import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  notify: vi.fn()
}))

vi.mock('../notify', () => ({ notify: m.notify }))
vi.mock('../shared', () => ({
  sharedLoad: async (key: string) => m.store.get(key) ?? null,
  sharedSave: async (key: string, value: unknown) => void m.store.set(key, value)
}))

const {
  addMemo,
  cancelMemo,
  listMemos,
  MAX_MEMOS,
  MEMOS_KEY,
  memoBody,
  parseMemos,
  splitDue,
  STALE_MS,
  startMemos
} = await import('./memos')

const MINUTE = 60_000
const NOW = new Date(2026, 11, 13, 10, 0).getTime()

beforeEach(() => {
  m.store.clear()
  m.notify.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('parseMemos', () => {
  it('garde les rappels valides, jette le reste', () => {
    const raw = {
      reminders: [
        { id: 'a', text: 'Appeler Léa', at: NOW },
        { id: 'b', text: 'x'.repeat(500), at: NOW + 1 },
        { id: 'c', text: 'sans date' },
        { id: 3, text: 'id numérique', at: NOW },
        null
      ]
    }
    const memos = parseMemos(raw)
    expect(memos.map((x) => x.id)).toEqual(['a', 'b'])
    expect(memos[1]?.text).toHaveLength(200)
  })

  it('fichier absent ou abîmé : liste vide', () => {
    expect(parseMemos(null)).toEqual([])
    expect(parseMemos({ reminders: 'oups' })).toEqual([])
  })
})

describe('splitDue', () => {
  const memo = (id: string, at: number) => ({ id, text: id, at })

  it("à l'heure, en retard, trop vieux, pas encore", () => {
    const split = splitDue(
      [
        memo('now', NOW - 10_000),
        memo('late', NOW - 30 * MINUTE),
        memo('stale', NOW - STALE_MS - 1),
        memo('later', NOW + MINUTE)
      ],
      NOW
    )
    expect(split.send).toEqual([
      { memo: memo('now', NOW - 10_000), late: false },
      { memo: memo('late', NOW - 30 * MINUTE), late: true }
    ])
    expect(split.keep.map((x) => x.id)).toEqual(['later'])
    expect(split.dropped).toBe(1)
  })

  it('corps de la notification', () => {
    const x = memo('Sortir le linge', NOW)
    expect(memoBody(x, false)).toBe('Sortir le linge')
    expect(memoBody(x, true)).toBe('Sortir le linge (en retard)')
  })
})

describe('stockage', () => {
  it('ajoute, liste par échéance, annule', async () => {
    const b = await addMemo('B', NOW + 2 * MINUTE)
    const a = await addMemo('A', NOW + MINUTE)
    expect(a?.id).toMatch(/^[0-9a-f]{8}$/)
    expect((await listMemos()).map((x) => x.text)).toEqual(['A', 'B'])
    expect(await cancelMemo(b?.id ?? '')).toMatchObject({ text: 'B' })
    expect(await cancelMemo('inconnu')).toBeNull()
    expect(parseMemos(m.store.get(MEMOS_KEY)).map((x) => x.text)).toEqual(['A'])
  })

  it('100 rappels au plus', async () => {
    m.store.set(MEMOS_KEY, {
      reminders: Array.from({ length: MAX_MEMOS }, (_, i) => ({ id: `m${i}`, text: 't', at: NOW }))
    })
    expect(await addMemo('de trop', NOW + MINUTE)).toBeNull()
  })

  it('ajouts simultanés : aucun perdu', async () => {
    await Promise.all([addMemo('1', NOW), addMemo('2', NOW), addMemo('3', NOW)])
    expect(await listMemos()).toHaveLength(3)
  })
})

describe('vérification', () => {
  it('envoie les rappels dus, retire envoyés et périmés', async () => {
    vi.useFakeTimers({ now: NOW })
    m.store.set(MEMOS_KEY, {
      reminders: [
        { id: 'a', text: 'Thé', at: NOW - 5 * 60 * MINUTE },
        { id: 'b', text: 'Vieux', at: NOW - STALE_MS - MINUTE },
        { id: 'c', text: 'Plus tard', at: NOW + MINUTE }
      ]
    })
    startMemos()
    await vi.advanceTimersByTimeAsync(0)
    expect(m.notify).toHaveBeenCalledTimes(1)
    expect(m.notify).toHaveBeenCalledWith('companion', {
      title: 'Rappel',
      body: 'Thé (en retard)',
      sticky: true
    })
    expect((await listMemos()).map((x) => x.id)).toEqual(['c'])

    await vi.advanceTimersByTimeAsync(90_000)
    expect(m.notify).toHaveBeenLastCalledWith('companion', {
      title: 'Rappel',
      body: 'Plus tard',
      sticky: true
    })
    expect(await listMemos()).toEqual([])
  })
})
