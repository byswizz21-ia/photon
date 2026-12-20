import { describe, expect, it } from 'vitest'
import { chooseMime, recordingName } from './recorder'

describe('recordingName', () => {
  it('date et heure locales, sans deux-points (interdits par Windows)', () => {
    const date = new Date(2026, 0, 5, 9, 3, 7)
    expect(recordingName(date)).toBe('Photon 2026-01-05 09-03-07.webm')
    expect(recordingName(date, 2)).toBe('Photon 2026-01-05 09-03-07 (2).webm')
  })
})

describe('chooseMime', () => {
  it('VP9 en premier, sinon le suivant disponible', () => {
    expect(chooseMime(() => true)).toBe('video/webm;codecs=vp9,opus')
    expect(chooseMime((m) => !m.includes('vp9'))).toBe('video/webm;codecs=h264,opus')
    expect(chooseMime(() => false)).toBe('')
  })
})
