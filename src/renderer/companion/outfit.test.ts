import { expect, test } from 'vitest'
import { WEB_STATUS, type CompanionBubble } from '../../shared/api'
import { createWardrobe, dress, outfitFor, outfitRate } from './outfit'

const bubble = (over: Partial<CompanionBubble>): CompanionBubble => ({
  open: true,
  available: true,
  busy: false,
  elsewhere: false,
  mode: 'question',
  approval: null,
  messages: [],
  conversation: 'c',
  ...over
})

test('un accessoire par situation', () => {
  const web = bubble({
    busy: true,
    messages: [{ role: 'assistant', text: '', status: WEB_STATUS }]
  })
  expect(outfitFor(web, false, false, null)).toBe('lens')
  expect(outfitFor({ ...web, busy: false }, false, false, null)).toBeNull()
  expect(outfitFor(null, true, false, null)).toBe('nightcap')
  expect(outfitFor(null, true, true, null)).toBeNull() // endormi avec son casque
  expect(outfitFor(null, false, false, null)).toBeNull()
  expect(outfitFor(null, false, false, 'glasses')).toBe('glasses')
  expect(outfitFor(null, false, true, 'beret')).toBeNull() // casque
  expect(outfitFor(null, true, false, 'beret')).toBe('nightcap')
})

test('change d’accessoire : l’ancien part, puis le nouveau arrive et se pose', () => {
  const w = createWardrobe()
  expect(dress(w, null, 1 / 60, false)).toBeNull()
  expect(outfitRate(w)).toBe(0)
  for (let i = 0; i < 180; i++) dress(w, 'cap', 1 / 60, false)
  expect(w.worn).toBe('cap')
  expect(outfitRate(w)).toBe(0)
  dress(w, 'lens', 1 / 60, false)
  expect(w.worn).toBe('cap')
  expect(outfitRate(w)).toBe(60)
  for (let i = 0; i < 240; i++) dress(w, 'lens', 1 / 60, false)
  expect(w.worn).toBe('lens')
  expect(outfitRate(w)).toBe(0)
})

test('mouvement réduit : posé tout de suite', () => {
  const w = createWardrobe()
  expect(dress(w, 'nightcap', 1 / 60, true)).toEqual({ kind: 'nightcap', on: 1 })
})
