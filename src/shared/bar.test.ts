import { describe, expect, it } from 'vitest'
import {
  BAR_ROOM,
  BAR_WIDTH,
  MAX_BAR,
  applyBarPatch,
  barRect,
  barWidgets,
  barWindow,
  parseBarPatch,
  parseBarSlot
} from './bar'
import type { WidgetInstance } from './model'

const widget = (id: string, bar?: { order: number; width: number }): WidgetInstance => ({
  id,
  type: id.replace(/-\d+$/, ''),
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  settings: {},
  ...(bar && { bar })
})

const create = (type: string, settings?: Record<string, unknown>): WidgetInstance | null =>
  type === 'unknown'
    ? null
    : { ...widget(`${type}-9`, { order: 0, width: 120 }), settings: settings ?? {} }

describe('barre : géométrie', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 }

  it('pose la bande en haut ou en bas de la zone', () => {
    expect(barRect(area, 'top', 56)).toEqual({ x: 0, y: 0, width: 1920, height: 56 })
    expect(barRect(area, 'bottom', 56)).toEqual({ x: 0, y: 984, width: 1920, height: 56 })
  })

  it('garde la place de la carte du côté de l’écran', () => {
    expect(barWindow(area, 'top', 56)).toEqual({ x: 0, y: 0, width: 1920, height: 56 + BAR_ROOM })
    const bottom = barWindow({ ...area, x: 1920, y: 10 }, 'bottom', 56)
    expect(bottom.y + bottom.height).toBe(1050)
    expect(bottom.x).toBe(1920)
  })

  it('décolle le dock du bord de gap px', () => {
    expect(barWindow(area, 'top', 56, 12)).toEqual({
      x: 0,
      y: 12,
      width: 1920,
      height: 56 + BAR_ROOM
    })
    const bottom = barWindow(area, 'bottom', 56, 12)
    expect(bottom.y + bottom.height).toBe(1040 - 12)
    expect(barWindow({ ...area, height: 200 }, 'bottom', 56, 12)).toEqual({ ...area, height: 188 })
  })

  it('ne dépasse jamais un écran trop petit', () => {
    expect(barWindow({ ...area, height: 200 }, 'top', 56).height).toBe(200)
  })
})

describe('barre : profil', () => {
  it('lit un champ bar abîmé comme absent, borne la largeur', () => {
    expect(parseBarSlot(null)).toBeNull()
    expect(parseBarSlot('x')).toBeNull()
    expect(parseBarSlot({ order: 2, width: 9999 })).toEqual({ order: 2, width: BAR_WIDTH.max })
    expect(parseBarSlot({})).toEqual({ order: 0, width: 160 })
  })

  it('range les widgets de la barre par rang, ignore ceux de la grille', () => {
    const list = [
      widget('a', { order: 2, width: 50 }),
      widget('b'),
      widget('c', { order: 0, width: 50 })
    ]
    expect(barWidgets(list).map((w) => w.id)).toEqual(['c', 'a'])
  })
})

describe('barre : gestes', () => {
  it('refuse les messages invalides', () => {
    expect(parseBarPatch(null)).toBeNull()
    expect(parseBarPatch({ kind: 'add', type: '../x' })).toBeNull()
    expect(parseBarPatch({ kind: 'remove', id: '' })).toBeNull()
    expect(parseBarPatch({ kind: 'settings', id: 'a', settings: [] })).toBeNull()
    expect(
      parseBarPatch({ kind: 'settings', id: 'a', settings: { t: 'x'.repeat(300_000) } })
    ).toBeNull()
    expect(parseBarPatch({ kind: 'nope' })).toBeNull()
  })

  it('borne rang et largeurs', () => {
    expect(parseBarPatch({ kind: 'add', type: 'image', at: -5 })).toEqual({
      kind: 'add',
      type: 'image',
      at: 0
    })
    expect(parseBarPatch({ kind: 'layout', items: [{ id: 'a', width: 1 }, { id: 3 }] })).toEqual({
      kind: 'layout',
      items: [{ id: 'a', width: BAR_WIDTH.min }]
    })
  })

  it('ajoute à l’endroit du dépôt et renumérote', () => {
    const list = [
      widget('a', { order: 0, width: 80 }),
      widget('grid'),
      widget('b', { order: 1, width: 80 })
    ]
    expect(
      applyBarPatch(
        list,
        { kind: 'add', type: 'image', at: 1, settings: { image: 'x.png' } },
        create
      )
    ).toBe(true)
    expect(barWidgets(list).map((w) => w.id)).toEqual(['a', 'image-9', 'b'])
    expect(list.find((w) => w.id === 'image-9')?.settings).toEqual({ image: 'x.png' })
    expect(list.find((w) => w.id === 'grid')?.bar).toBeUndefined()
  })

  it('garde la largeur dans le dock, l’oublie quand le geste ne la donne plus', () => {
    expect(parseBarSlot({ order: 1, width: 80, dock: 9999 })).toEqual({
      order: 1,
      width: 80,
      dock: BAR_WIDTH.max
    })
    const list = [widget('a', { order: 0, width: 80 }), widget('b', { order: 1, width: 80 })]
    const items = [{ id: 'a', width: 80, dock: 300 }]
    applyBarPatch(list, parseBarPatch({ kind: 'layout', items })!, create)
    expect(list.map((w) => w.bar)).toEqual([
      { order: 0, width: 80, dock: 300 },
      { order: 1, width: 80 }
    ])
    applyBarPatch(list, { kind: 'layout', items: [{ id: 'a', width: 80 }] }, create)
    expect(list[0]?.bar).toEqual({ order: 0, width: 80 })
  })

  it('refuse un type inconnu et une barre pleine', () => {
    const list = Array.from({ length: MAX_BAR }, (_, i) => widget(`w${i}`, { order: i, width: 80 }))
    expect(applyBarPatch(list, { kind: 'add', type: 'image', at: 0 }, create)).toBe(false)
    expect(applyBarPatch([], { kind: 'add', type: 'unknown', at: 0 }, create)).toBe(false)
  })

  it('range et redimensionne ; les oubliés passent à la fin', () => {
    const list = [
      widget('a', { order: 0, width: 80 }),
      widget('b', { order: 1, width: 80 }),
      widget('c', { order: 2, width: 80 })
    ]
    applyBarPatch(
      list,
      {
        kind: 'layout',
        items: [
          { id: 'c', width: 200 },
          { id: 'a', width: 90 },
          { id: 'zz', width: 1 }
        ]
      },
      create
    )
    expect(barWidgets(list).map((w) => [w.id, w.bar?.width])).toEqual([
      ['c', 200],
      ['a', 90],
      ['b', 80]
    ])
  })

  it('retire seulement un widget de la barre, fusionne les réglages', () => {
    const list = [
      widget('a', { order: 0, width: 80 }),
      widget('g'),
      widget('b', { order: 1, width: 80 })
    ]
    expect(applyBarPatch(list, { kind: 'remove', id: 'g' }, create)).toBe(false)
    expect(applyBarPatch(list, { kind: 'remove', id: 'a' }, create)).toBe(true)
    expect(list.map((w) => w.id)).toEqual(['g', 'b'])
    expect(list[1]?.bar?.order).toBe(0)
    list[1]!.settings = { keep: 1 }
    applyBarPatch(list, { kind: 'settings', id: 'b', settings: { city: 'Lyon' } }, create)
    expect(list[1]?.settings).toEqual({ keep: 1, city: 'Lyon' })
  })
})
