import { describe, expect, test } from 'vitest'
import { type Emotion, EMOTION_LOOPS, emotionPose } from './emotions'

const ONCE: Emotion[] = [
  'happy',
  'surprised',
  'error',
  'curious',
  'stretch',
  'love',
  'dizzy',
  'flip',
  'hello',
  'cheer'
]
const ALL: Emotion[] = ['neutral', 'thinking', 'worried', 'asleep', ...ONCE]

describe('emotionPose', () => {
  test('les émotions « once » finissent, les boucles jamais', () => {
    for (const e of ONCE) {
      expect(EMOTION_LOOPS[e]).toBe(false)
      expect(emotionPose(e, 0, false, 20).done).toBe(false)
      expect(emotionPose(e, 60_000, false, 20).done).toBe(true)
    }
    for (const e of ALL.filter((x) => !ONCE.includes(x))) {
      expect(EMOTION_LOOPS[e]).toBe(true)
      expect(emotionPose(e, 600_000, false, 20).done).toBe(false)
    }
  })

  test('une émotion « once » finie revient au repos', () => {
    const { pose } = emotionPose('happy', 1500, false, 20)
    expect(pose.y).toBeCloseTo(0, 6)
    expect(pose.sx).toBeCloseTo(1, 6)
    expect(pose.eyeArc).toBeCloseTo(0, 6)
    expect(pose.halo).toBeCloseTo(0.6, 6)
  })

  test('ne renvoie que les propriétés animées', () => {
    const { pose } = emotionPose('error', 500, false, 20)
    expect(pose.eyeCross).toBe(1)
    expect(pose.err).toBeGreaterThan(0.5)
    expect(pose.spin).toBeUndefined()
    expect(pose.x).toBeUndefined()
  })

  test('les décalages x/y suivent le rayon (planche réglée pour R = 20)', () => {
    const at20 = emotionPose('happy', 340, false, 20).pose.y ?? 0
    const at28 = emotionPose('happy', 340, false, 28).pose.y ?? 0
    expect(at20).toBeCloseTo(-16, 6)
    expect(at28).toBeCloseTo(-16 * 1.4, 6)
    expect(emotionPose('worried', 340, false, 40).pose.x).toBeCloseTo(2.4, 6)
  })

  test('sommeil : yeux en trait, aplati, halo faible, puis boucle', () => {
    const { pose } = emotionPose('asleep', 900, false, 20)
    expect(pose.eyeLine).toBe(1)
    expect(pose.eyeOpen).toBe(0)
    expect(pose.sy).toBeCloseTo(0.86, 6)
    expect(pose.halo).toBeCloseTo(0.2, 6)
    // La boucle [900, 6100] ne rejoue pas l'endormissement
    const later = emotionPose('asleep', 900 + 5200 * 3 + 100, false, 20).pose
    expect(later.eyeLine).toBe(1)
    expect(later.sy).toBeLessThan(0.9)
  })

  test('mouvement réduit : bornes et pas de mouvement', () => {
    for (const e of ALL) {
      for (let t = 0; t <= 7000; t += 10) {
        const { pose } = emotionPose(e, t, true, 20)
        for (const k of ['sx', 'sy', 'sc'] as const) {
          const v = pose[k]
          if (v === undefined) continue
          expect(v).toBeGreaterThanOrEqual(0.97 - 1e-9)
          expect(v).toBeLessThanOrEqual(1.03 + 1e-9)
        }
        if (pose.haloScale !== undefined) {
          expect(pose.haloScale).toBeGreaterThanOrEqual(0.94 - 1e-9)
          expect(pose.haloScale).toBeLessThanOrEqual(1.06 + 1e-9)
        }
        expect(pose.rot).toBeUndefined()
        expect(pose.spin).toBeUndefined()
        expect(pose.ring).toBeUndefined()
        expect(pose.x).toBeUndefined()
        expect(pose.y).toBeUndefined()
      }
    }
  })

  test('mouvement réduit : yeux, halo et teinte conservés', () => {
    expect(emotionPose('happy', 600, true, 20).pose.eyeArc).toBe(1)
    expect(emotionPose('error', 600, true, 20).pose.eyeCross).toBe(1)
    expect(emotionPose('worried', 1000, true, 20).pose.warn).toBeCloseTo(0.85, 6)
    expect(emotionPose('surprised', 400, true, 20).pose.eyeScale).toBe(1.35)
    expect(emotionPose('thinking', 0, true, 20).pose.spark).toBe(1)
  })
})
