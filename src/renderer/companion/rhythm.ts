// Mode écoute (V5) : le micro entend-il de la musique ? Une voix ou un bruit font des « battements »
// irréguliers ; la musique, des battements réguliers. Pur, testé.
import type { GrooveFrame } from './groove'

const WINDOW_MS = 4000 // battements regardés
const MIN_BEATS = 5 // dans la fenêtre, pour décider
const TOLERANCE = 0.2 // écart toléré autour de l'intervalle médian (ou de son double, sa moitié)
const REGULAR = 0.7 // part des intervalles réguliers pour dire « musique »
const HOLD_MS = 6000 // musique gardée après le dernier passage régulier (pont, couplet calme)

export interface Rhythm {
  beats: number[] // instants des battements récents (ms)
  count: number // dernier compteur de battements lu
  lastMusic: number // dernier instant où la musique a été reconnue, -Infinity : jamais
}

export const createRhythm = (): Rhythm => ({ beats: [], count: 0, lastMusic: -Infinity })

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

// Intervalle régulier : proche de la médiane, de son double ou de sa moitié (battement manqué
// ou contretemps).
const regular = (gap: number, m: number): boolean =>
  [m, m * 2, m / 2].some((ref) => Math.abs(gap - ref) <= ref * TOLERANCE)

// Musique entendue à cet instant.
export function hears(r: Rhythm, frame: GrooveFrame, now: number): boolean {
  if (frame.count < r.count) r.beats = [] // oreille repartie de zéro
  if (frame.count > r.count) r.beats.push(now)
  r.count = frame.count
  r.beats = r.beats.filter((t) => now - t <= WINDOW_MS)
  if (!frame.silent && r.beats.length >= MIN_BEATS) {
    const gaps = r.beats.slice(1).map((t, i) => t - (r.beats[i] ?? t))
    const m = median(gaps)
    const ok = gaps.filter((gap) => regular(gap, m)).length
    if (m > 0 && ok / gaps.length >= REGULAR) r.lastMusic = now
  }
  return !frame.silent && now - r.lastMusic <= HOLD_MS
}
