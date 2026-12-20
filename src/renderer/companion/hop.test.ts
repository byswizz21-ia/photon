import { describe, expect, test } from 'vitest'
import type { CompanionWorld, Platform } from '../../shared/api'
import { pickHop } from './hop'

const D = 60 // diamètre du corps

function plat(
  id: string,
  win: string | null,
  x1: number,
  x2: number,
  y: number,
  screen = 1
): Platform {
  return { id, win, x1, x2, y, left: x1, screen }
}

function world(platforms: Platform[], busy = false): CompanionWorld {
  return {
    screens: [
      { id: 1, area: { x: 0, y: 0, width: 1920, height: 1040 }, busy },
      { id: 2, area: { x: 1920, y: 0, width: 1920, height: 1040 }, busy: false }
    ],
    platforms,
    active: null,
    cursor: { x: 0, y: 0 },
    time: 0
  }
}

const first = (): number => 0
const last = (): number => 0.999

describe('pickHop', () => {
  test('vise le milieu du segment d’une fenêtre voisine', () => {
    const w = world([plat('a', 'A', 100, 500, 400), plat('b', 'B', 600, 1000, 300)])
    expect(pickHop(w, 300, 400, D, 1, first)).toEqual({ x: 800, y: 300 })
  })

  test('jamais la fenêtre portée, même par un autre de ses segments', () => {
    const w = world([plat('a1', 'A', 100, 300, 400), plat('a2', 'A', 400, 700, 400)])
    expect(pickHop(w, 200, 400, D, 1, first)).toBeNull()
  })

  test('posé sur le sol : un autre sol du même écran est exclu, une fenêtre non', () => {
    const w = world([
      plat('f1', null, 0, 800, 1040),
      plat('f2', null, 900, 1920, 1040),
      plat('b', 'B', 300, 700, 800)
    ])
    expect(pickHop(w, 400, 1040, D, 1, first)).toEqual({ x: 500, y: 800 })
  })

  test('seulement sur l’écran du calque', () => {
    const w = world([plat('a', 'A', 100, 500, 400), plat('b', 'B', 1950, 2300, 400, 2)])
    expect(pickHop(w, 300, 400, D, 1, first)).toBeNull()
  })

  test('segment plus étroit que le corps : ignoré', () => {
    const w = world([plat('a', 'A', 100, 500, 400), plat('b', 'B', 600, 600 + D - 1, 400)])
    expect(pickHop(w, 300, 400, D, 1, first)).toBeNull()
  })

  test('centre visible à plus de 600 px : ignoré', () => {
    const w = world([plat('a', 'A', 0, 200, 400), plat('b', 'B', 800, 1000, 400)])
    expect(pickHop(w, 100, 400, D, 1, first)).toBeNull()
    const near = world([plat('a', 'A', 0, 200, 400), plat('b', 'B', 600, 800, 400)])
    expect(pickHop(near, 100, 400, D, 1, first)).toEqual({ x: 700, y: 400 })
  })

  test('écran en plein écran : rien', () => {
    const w = world([plat('a', 'A', 100, 500, 400), plat('b', 'B', 600, 1000, 300)], true)
    expect(pickHop(w, 300, 400, D, 1, first)).toBeNull()
  })

  test('tirage au hasard parmi les candidates', () => {
    const w = world([
      plat('a', 'A', 100, 500, 400),
      plat('b', 'B', 600, 800, 300),
      plat('c', 'C', 200, 400, 200)
    ])
    expect(pickHop(w, 300, 400, D, 1, first)).toEqual({ x: 700, y: 300 })
    expect(pickHop(w, 300, 400, D, 1, last)).toEqual({ x: 300, y: 200 })
    expect(pickHop(w, 300, 400, D, 1, () => 1)).toEqual({ x: 300, y: 200 })
  })

  test('en l’air (aucune plateforme sous lui) : toute plateforme proche convient', () => {
    const w = world([plat('a', 'A', 100, 500, 400)])
    expect(pickHop(w, 300, 380, D, 1, first)).toEqual({ x: 300, y: 400 })
  })
})
