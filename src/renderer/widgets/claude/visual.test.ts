import { describe, expect, it } from 'vitest'
import { formatValue, linePoints, parseVisual, ratio } from './visual'

const json = (v: unknown): string => JSON.stringify(v)

describe('parseVisual', () => {
  it('barres : libellés, valeurs, unité', () => {
    const v = parseVisual(
      json({
        type: 'barres',
        titre: 'Processeur',
        unite: '%',
        donnees: [
          { label: 'Chrome', valeur: 34 },
          { label: 'Code', valeur: 12.5 }
        ]
      })
    )
    expect(v).toEqual({
      kind: 'bars',
      title: 'Processeur',
      unit: '%',
      data: [
        { label: 'Chrome', value: 34 },
        { label: 'Code', value: 12.5 }
      ]
    })
  })

  it('jauges : max obligatoire et positif', () => {
    const ok = parseVisual(
      json({ type: 'jauges', donnees: [{ label: 'RAM', valeur: 11, max: 16, unite: 'Go' }] })
    )
    expect(ok).toEqual({
      kind: 'gauges',
      data: [{ label: 'RAM', value: 11, max: 16, unit: 'Go' }]
    })
    expect(parseVisual(json({ type: 'jauges', donnees: [{ label: 'RAM', valeur: 1 }] }))).toBeNull()
    expect(
      parseVisual(json({ type: 'jauges', donnees: [{ label: 'RAM', valeur: 1, max: 0 }] }))
    ).toBeNull()
  })

  it('courbe : 2 points au moins', () => {
    const one = { type: 'courbe', donnees: [{ label: '8 h', valeur: 4 }] }
    expect(parseVisual(json(one))).toBeNull()
    const two = { ...one, donnees: [...one.donnees, { label: '12 h', valeur: 9 }] }
    expect(parseVisual(json(two))).toMatchObject({ kind: 'line', data: [{}, {}] })
  })

  it('chiffres : valeur texte ou nombre, unité collée', () => {
    const v = parseVisual(
      json({
        type: 'chiffres',
        donnees: [
          { label: 'Maintenant', valeur: 12, unite: '°C', detail: 'Nuageux' },
          { label: 'Tâches', valeur: '3' }
        ]
      })
    )
    expect(v).toEqual({
      kind: 'figures',
      data: [
        { label: 'Maintenant', value: '12 °C', detail: 'Nuageux' },
        { label: 'Tâches', value: '3', detail: '' }
      ]
    })
  })

  it('refuse JSON cassé, type inconnu, trop de données, valeurs non finies', () => {
    expect(parseVisual('{"type":"barres",')).toBeNull() // réponse encore en cours
    expect(parseVisual(json({ type: 'camembert', donnees: [] }))).toBeNull()
    const many = Array.from({ length: 9 }, (_, i) => ({ label: `p${i}`, valeur: i }))
    expect(parseVisual(json({ type: 'barres', donnees: many }))).toBeNull()
    expect(parseVisual(json({ type: 'barres', donnees: [{ label: 'x', valeur: '3' }] }))).toBeNull()
    expect(parseVisual(json({ type: 'barres', donnees: [{ label: 'x', valeur: -1 }] }))).toBeNull()
    expect(parseVisual(json({ type: 'barres', donnees: [{ label: '', valeur: 1 }] }))).toBeNull()
  })

  it('coupe les libellés trop longs', () => {
    const v = parseVisual(json({ type: 'barres', donnees: [{ label: 'a'.repeat(99), valeur: 1 }] }))
    expect(v?.kind === 'bars' && v.data[0]?.label.length).toBe(40)
  })
})

describe('mise en forme', () => {
  it('formatValue : virgule, décimale seulement sous 10, unité insécable', () => {
    expect(formatValue(12)).toBe('12')
    expect(formatValue(3.456, 'Go')).toBe('3,5 Go')
    expect(formatValue(42.7, '%')).toBe('43 %')
  })

  it('ratio borné', () => {
    expect(ratio(8, 16)).toBe(0.5)
    expect(ratio(20, 16)).toBe(1)
    expect(ratio(-1, 16)).toBe(0)
  })

  it('linePoints : min en bas, max en haut, bords avec marge', () => {
    const pts = linePoints(
      [
        { label: 'a', value: 0 },
        { label: 'b', value: 10 }
      ],
      100,
      50,
      5
    )
    expect(pts).toEqual([
      { x: 5, y: 45 },
      { x: 95, y: 5 }
    ])
  })
})
