import { describe, expect, it } from 'vitest'
import { detachActivity, detachPlan, dropActivity, nextVolume, wheelSteps } from './islandActions'

describe('wheelSteps', () => {
  it('un cran de souris vers le haut = +1', () => {
    expect(wheelSteps(0, -100)).toEqual({ steps: 1, rest: 0 })
    expect(wheelSteps(0, 300)).toEqual({ steps: -3, rest: 0 })
  })

  it('cumule les petits deltas du pavé tactile', () => {
    const a = wheelSteps(0, -40)
    expect(a).toEqual({ steps: 0, rest: 40 })
    const b = wheelSteps(a.rest, -70)
    expect(b).toEqual({ steps: 1, rest: 10 })
  })

  it('compte les lignes (3 par cran) et ignore les pages', () => {
    expect(wheelSteps(0, -3, 1).steps).toBe(1)
    expect(wheelSteps(0, -1, 2)).toEqual({ steps: 0, rest: 0 })
    expect(wheelSteps(5, Number.NaN)).toEqual({ steps: 0, rest: 5 })
  })
})

describe('nextVolume', () => {
  it('avance de 2 % par cran, borné à 0-100', () => {
    expect(nextVolume(40, 1)).toBe(42)
    expect(nextVolume(40, -3)).toBe(34)
    expect(nextVolume(99, 1)).toBe(100)
    expect(nextVolume(1, -1)).toBe(0)
  })

  it('jamais plus de 10 crans par envoi', () => {
    expect(nextVolume(0, 500)).toBe(20)
    expect(nextVolume(100, -500)).toBe(80)
  })
})

describe('dropActivity', () => {
  it('dit combien de fichiers sont arrivés', () => {
    expect(dropActivity(1, 1).title).toBe("1 fichier sur l'Étagère")
    expect(dropActivity(3, 4).title).toBe("3 fichiers sur l'Étagère")
    expect(dropActivity(0, 2).title).toBe("Rien d'ajouté")
  })
})

describe('detachPlan', () => {
  const desk = { x: 0, y: 0, width: 300, height: 200 }

  it('réutilise le widget du service, épinglé ou non', () => {
    expect(detachPlan([{ id: 'a', type: 'spotify' }], 'spotify', 8)).toEqual({
      do: 'pin',
      id: 'a'
    })
    expect(detachPlan([{ id: 'a', type: 'spotify', desk }], 'spotify', 8)).toEqual({
      do: 'already'
    })
  })

  it('en crée un sinon, sauf bureau plein', () => {
    expect(detachPlan([{ id: 'a', type: 'deezer' }], 'spotify', 8)).toEqual({ do: 'add' })
    expect(detachPlan([{ id: 'a', type: 'clock', desk }], 'spotify', 1)).toEqual({ do: 'full' })
  })

  it("dit ce qui s'est passé", () => {
    expect(detachActivity({ do: 'add' }, 'Spotify').title).toBe('Lecteur posé sur le bureau')
    expect(detachActivity({ do: 'already' }, 'Spotify').title).toBe('Déjà sur le bureau')
    expect(detachActivity({ do: 'full' }, 'Spotify').title).toBe('Bureau plein')
  })
})
