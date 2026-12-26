import { describe, expect, test } from 'vitest'
import { createToy, reactionTo, watchCursor } from './play'

const D = 40

describe('watchCursor', () => {
  // Cercle de rayon r autour de lui, tours complets en ms.
  function circle(turns: number, r: number, ms = 1500, back = false): (string | null)[] {
    const toy = createToy()
    const out: (string | null)[] = []
    for (let i = 0; i <= 90; i++) {
      const u = i / 90
      const a = (back && u > 0.5 ? 1 - u : u) * turns * 2 * Math.PI
      out.push(watchCursor(toy, { x: Math.cos(a) * r, y: Math.sin(a) * r }, 0, 0, D, 1000 + u * ms))
    }
    return out.filter(Boolean)
  }
  test('trois tours autour de lui : tournis ; un tour, aller-retour ou trop loin : rien', () => {
    expect(circle(3.2, 60)).toEqual(['dizzy'])
    expect(circle(1, 60)).toEqual([])
    expect(circle(4, 60, 1500, true)).toEqual([])
    expect(circle(3.2, 400, 20_000)).toEqual([])
  })

  test('passage éclair tout près : sursaut, une seule fois', () => {
    const toy = createToy()
    const pass = (t: number, y: number): string | null => {
      watchCursor(toy, { x: -300, y }, 0, 0, D, t)
      return watchCursor(toy, { x: 300, y }, 0, 0, D, t + 16)
    }
    expect(pass(1000, 500)).toBeNull()
    expect(pass(2000, 10)).toBe('surprised')
    expect(pass(3000, 10)).toBeNull()
    expect(pass(90_000, 10)).toBe('surprised')
  })
})

test('mots qui le font réagir, jamais une vraie demande', () => {
  expect(reactionTo('MERCI !!')).toBe('love')
  expect(reactionTo('T’es trop mignon')).toBe('love')
  expect(reactionTo('fais un salto')).toBe('flip')
  expect(reactionTo('J’ai réussi mon exam')).toBe('cheer')
  expect(reactionTo('coucou')).toBe('hello')
  expect(reactionTo('ouvre Spotify')).toBeNull()
  expect(reactionTo('')).toBeNull()
  expect(reactionTo('merci '.repeat(20))).toBeNull()
})
