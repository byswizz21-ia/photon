import { describe, expect, it } from 'vitest'
import { QUIET_FRAME, type GrooveFrame } from './groove'
import { createRhythm, hears } from './rhythm'

const frame = (count: number, silent = false): GrooveFrame => ({
  ...QUIET_FRAME,
  level: silent ? 0 : 0.6,
  count,
  silent
})

// Battements aux instants donnés, lus à 60 images/s ; renvoie la dernière réponse.
function listen(times: number[], until: number, silentFrom = Infinity): boolean {
  const r = createRhythm()
  let count = 0
  let heard = false
  for (let now = 0; now <= until; now += 16) {
    while (count < times.length && (times[count] ?? Infinity) <= now) count++
    heard = hears(r, frame(count, now >= silentFrom), now)
  }
  return heard
}

const every = (ms: number, n: number, from = 0): number[] =>
  Array.from({ length: n }, (_, i) => from + i * ms)

describe('mode écoute : musique au micro', () => {
  it('battements réguliers à 120 bpm : musique', () => {
    expect(listen(every(500, 8), 4000)).toBe(true)
  })

  it('quelques battements manqués : toujours de la musique', () => {
    const times = every(500, 12).filter((_, i) => i !== 3 && i !== 7)
    expect(listen(times, 6000)).toBe(true)
  })

  it('voix ou bruit (battements irréguliers) : pas de musique', () => {
    expect(listen([0, 130, 900, 1050, 1900, 2600, 2750, 3700], 3800)).toBe(false)
  })

  it('trop peu de battements : pas encore', () => {
    expect(listen(every(500, 4), 2000)).toBe(false)
  })

  it('gardée 6 s après la musique, puis plus rien', () => {
    expect(listen(every(500, 8), 3500 + 5000)).toBe(true)
    expect(listen(every(500, 8), 3500 + 9000)).toBe(false) // dernier passage reconnu ≈ 5,5 s
  })

  it('silence : coupé tout de suite', () => {
    expect(listen(every(500, 10), 5000, 4800)).toBe(false)
  })

  it('oreille repartie (compteur revenu à zéro) : on oublie les anciens battements', () => {
    const r = createRhythm()
    hears(r, frame(10), 0)
    hears(r, frame(0), 16)
    expect(r.beats).toEqual([])
  })
})
