// Oreille du compagnon : spectre → niveaux, bandes, battements, tempo, drop, humeur.
// Pur (aucune API du navigateur) : listen.ts lit l'analyseur, la danse lit les images.
// Tout se calcule en dB : un gain de volume n'est qu'un décalage, que le pic glissant efface.

export const GROOVE_BANDS = 24
// Échelle des octets de getByteFrequencyData (listen.ts règle l'analyseur dessus).
export const MIN_DB = -100
export const MAX_DB = -10

export type Mood = 'calm' | 'groove' | 'wild'

export interface GrooveFrame {
  level: number // 0..1 énergie globale, gain automatique
  bass: number // 0..1 basses (≈ 40–140 Hz), même gain
  bands: readonly number[] // GROOVE_BANDS valeurs 0..1, graves → aigus, lissées
  beat: boolean // battement détecté à cette image
  strength: number // 0..1 force du dernier battement
  beatMs: number // intervalle médian des derniers battements, 300..1000
  phase: number // 0..1 depuis le dernier battement
  count: number // battements depuis le départ
  drop: boolean // drop à cette image (au plus un toutes les 10 s)
  mood: Mood
  silent: boolean // presque rien depuis 1,5 s
}

// Réglages de l'oreille (chiffres calés sur de vrais morceaux passés dans un analyseur simulé).
const LOW_HZ = 40
const HIGH_HZ = 12000
const BASS_HZ = 140
const SILENCE_DB = -75 // bande la plus forte sous ce seuil : rien n'est joué
const SILENT_MS = 1500
const FLOOR_DB = -55 // plancher du pic : un son faible reste faible (anti-bruit)
const PEAK_FALL = 3 // dB/s : le pic glissant redescend lentement
const SPAN_DB = 45 // dynamique affichée sous le pic
const ATTACK_S = 0.03 // bandes : montée rapide
const RELEASE_S = 0.25 // bandes : descente lente
const BASS_RELEASE_S = 0.12
const STATS_S = 1.2 // moyenne et écart-type glissants des montées des basses
const RISE_MS = 70 // fenêtre de la montée des basses
const BEAT_K = 2 // seuil = moyenne + k·écart-type des montées…
const BEAT_MIN_DB = 6 // … et au moins cette montée
const BEAT_LEVEL = 0.4 // basse assez forte (après gain) pour compter
const BEAT_REARM = 0.5 // réarmé quand la montée retombe sous 50 % du seuil
const BEAT_GAP_MS = 280
const STRONG_DB = 24 // montée qui donne une force de 1
const DEFAULT_BEAT_MS = 500
const MIN_BEAT_MS = 300
const MAX_BEAT_MS = 1000
const TEMPO_WINDOW_MS = 8000 // battements gardés pour le tempo
const TEMPO_PAIR_MS = 4000 // écart max entre deux battements comparés
const TEMPO_MIN_BEATS = 4
const TEMPO_JITTER_MS = 25 // flou toléré sur un écart (images à 60 Hz, lissage)
const TEMPO_STICK = 1.25 // une nouvelle période doit expliquer 25 % de mieux
const TEMPO_RESET_MS = 2500 // plus de battement depuis ce délai : nouveau tempo à apprendre
const SHORT_S = 0.25 // énergie courte du drop
const LONG_S = 8 // énergie longue du drop (montée)
const LONG_FALL_S = 2.5 // énergie longue du drop (descente)
const DROP_DB = 6 // énergie courte ≫ longue
const DROP_BASS = 0.5 // et des basses franches (pas de drop sur une berceuse)
const DROP_WARM_MS = 3000 // son continu exigé avant un drop (pas sur une reprise après pause)
const DROP_GAP_MS = 10000
const MOOD_S = 4 // lissage de l'énergie d'humeur
const MOOD_GAP_MS = 4000
const MOOD_HOLD_MS = 1000 // une humeur doit se confirmer avant de s'installer
const BEATLESS_MS = 3000 // pas de battement depuis ce délai : calme
const CALM_BPM = 95
const WILD_BPM = 125
const CALM_ENERGY = 0.3
const WILD_ENERGY = 0.5
const MOOD_BPM_HYST = 3
const MOOD_ENERGY_HYST = 0.04

// Puissance linéaire de chaque octet (lu en dB entre MIN_DB et MAX_DB).
const POWER = Array.from({ length: 256 }, (_, b) =>
  Math.pow(10, (MIN_DB + (b / 255) * (MAX_DB - MIN_DB)) / 10)
)

// Plage de cases d'une bande ; at ≥ 0 : bande plus fine qu'une case, interpolée à cette position.
interface Span {
  lo: number
  hi: number
  at: number
}

interface Layout {
  bins: number
  rate: number
  bands: Span[]
  bass: Span
  all: Span
}

export interface GrooveState {
  last: number // dernier now (ms)
  layout: Layout | null
  bands: number[]
  level: number
  bass: number
  peak: number
  quietSince: number
  // battements
  recent: [t: number, db: number][] // basses des dernières ≈ 70 ms
  mean: number // montées des basses : moyenne et variance glissantes
  variance: number
  armed: boolean
  lastBeat: number
  strength: number
  times: number[] // instants des derniers battements
  beatMs: number
  count: number
  // drop
  short: number
  long: number
  warm: number
  lastDrop: number
  // humeur
  fullness: number
  vigor: number
  mood: Mood
  moodSince: number
  candidate: Mood
  candidateSince: number
}

export function createGroove(): GrooveState {
  return {
    last: NaN,
    layout: null,
    bands: new Array<number>(GROOVE_BANDS).fill(0),
    level: 0,
    bass: 0,
    peak: FLOOR_DB,
    quietSince: -Infinity,
    recent: [],
    mean: 0,
    variance: 0,
    armed: true,
    lastBeat: -Infinity,
    strength: 0,
    times: [],
    beatMs: DEFAULT_BEAT_MS,
    count: 0,
    short: NaN,
    long: NaN,
    warm: 0,
    lastDrop: -Infinity,
    fullness: 0,
    vigor: 0,
    mood: 'calm',
    moodSince: -Infinity,
    candidate: 'calm',
    candidateSince: -Infinity
  }
}

export const QUIET_FRAME: GrooveFrame = Object.freeze({
  level: 0,
  bass: 0,
  bands: Object.freeze(new Array<number>(GROOVE_BANDS).fill(0)),
  beat: false,
  strength: 0,
  beatMs: DEFAULT_BEAT_MS,
  phase: 0,
  count: 0,
  drop: false,
  mood: 'calm',
  silent: true
})

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

// Rapproche cur de target avec une constante de temps tau (s).
const ease = (cur: number, target: number, dt: number, tau: number): number =>
  cur + (target - cur) * (1 - Math.exp(-dt / tau))

function span(fromHz: number, toHz: number, binHz: number, bins: number): Span {
  const lo = Math.max(1, Math.ceil(fromHz / binHz))
  const hi = Math.min(bins, Math.ceil(toHz / binHz))
  return hi > lo ? { lo, hi, at: -1 } : { lo, hi: lo, at: Math.sqrt(fromHz * toHz) / binHz }
}

function layoutFor(bins: number, rate: number): Layout {
  const binHz = rate / (2 * bins)
  const ratio = HIGH_HZ / LOW_HZ
  const bands: Span[] = []
  for (let i = 0; i < GROOVE_BANDS; i++) {
    const from = LOW_HZ * Math.pow(ratio, i / GROOVE_BANDS)
    const to = LOW_HZ * Math.pow(ratio, (i + 1) / GROOVE_BANDS)
    bands.push(span(from, to, binHz, bins))
  }
  return {
    bins,
    rate,
    bands,
    bass: span(LOW_HZ, BASS_HZ, binHz, bins),
    all: span(LOW_HZ, HIGH_HZ, binHz, bins)
  }
}

const power = (freq: Uint8Array, i: number): number => POWER[freq[i] ?? 0] ?? 0

// Puissance moyenne d'une plage, rendue en dB.
function spanDb(freq: Uint8Array, s: Span): number {
  let p = 0
  if (s.at >= 0) {
    const i = Math.floor(s.at)
    const f = s.at - i
    p = power(freq, i) * (1 - f) + power(freq, i + 1) * f
  } else {
    for (let i = s.lo; i < s.hi; i++) p += power(freq, i)
    p /= s.hi - s.lo
  }
  return 10 * Math.log10(Math.max(p, 1e-12))
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

// Score d'une période : somme sur les paires de battements de la justesse avec un multiple k
// de la période (pondérée 1/k), fois une préférence douce pour ≈ 120 bpm (choix de l'octave).
function periodScore(times: readonly number[], p: number): number {
  let score = 0
  for (let i = 0; i < times.length; i++) {
    for (let j = i + 1; j < times.length; j++) {
      const d = (times[j] ?? 0) - (times[i] ?? 0)
      if (d > TEMPO_PAIR_MS) break
      const k = Math.max(1, Math.round(d / p))
      const err = (d - k * p) / TEMPO_JITTER_MS
      score += Math.exp(-0.5 * err * err) / k
    }
  }
  const octaves = Math.log2(p / DEFAULT_BEAT_MS)
  return score * Math.exp(-0.5 * octaves * octaves)
}

// Tempo : la période (300..1000 ms) dont les multiples expliquent le mieux les écarts entre
// battements (un battement manqué ou en trop ne la fausse pas), affinée par la médiane des
// intervalles qui la suivent. La période en cours n'est quittée que pour nettement mieux.
function estimateBeat(times: readonly number[], current: number): number | null {
  if (times.length < TEMPO_MIN_BEATS) return null
  let best = periodScore(times, current) * TEMPO_STICK
  let period = current
  for (let p = MIN_BEAT_MS; p <= MAX_BEAT_MS; p += 10) {
    const score = periodScore(times, p)
    if (score > best) {
      best = score
      period = p
    }
  }
  const fits: number[] = []
  for (let i = 1; i < times.length; i++) {
    const d = (times[i] ?? 0) - (times[i - 1] ?? 0)
    const k = Math.max(1, Math.round(d / period))
    if (Math.abs(d - k * period) < 0.1 * period) fits.push(d / k)
  }
  const ms = fits.length ? median(fits) : period
  return Math.min(MAX_BEAT_MS, Math.max(MIN_BEAT_MS, ms))
}

function pickMood(s: GrooveState, now: number, silent: boolean): Mood {
  if (silent || now - s.lastBeat > BEATLESS_MS) return 'calm'
  const bpm = 60000 / s.beatMs
  const energy = (s.fullness + s.vigor) / 2
  // Hystérésis : quitter l'humeur en cours demande de franchir le seuil d'un cran
  const calmBpm = CALM_BPM + (s.mood === 'calm' ? MOOD_BPM_HYST : -MOOD_BPM_HYST)
  const calmEnergy = CALM_ENERGY + (s.mood === 'calm' ? MOOD_ENERGY_HYST : -MOOD_ENERGY_HYST)
  const wildBpm = WILD_BPM + (s.mood === 'wild' ? -MOOD_BPM_HYST : MOOD_BPM_HYST)
  const wildEnergy = WILD_ENERGY + (s.mood === 'wild' ? -MOOD_ENERGY_HYST : MOOD_ENERGY_HYST)
  if (bpm < calmBpm || energy < calmEnergy) return 'calm'
  if (bpm >= wildBpm && energy >= wildEnergy) return 'wild'
  return 'groove'
}

// freq : getByteFrequencyData (0..255) ; sampleRate du contexte audio ; now en ms.
export function analyse(
  state: GrooveState,
  freq: Uint8Array,
  sampleRate: number,
  now: number
): GrooveFrame {
  const s = state
  const dt = Number.isFinite(s.last) ? Math.min(0.1, Math.max(0, (now - s.last) / 1000)) : 1 / 60
  s.last = now
  if (!s.layout || s.layout.bins !== freq.length || s.layout.rate !== sampleRate) {
    s.layout = layoutFor(freq.length, sampleRate)
  }
  const layout = s.layout

  // Mesures brutes en dB
  const raw = layout.bands.map((b) => spanDb(freq, b))
  const bassDb = spanDb(freq, layout.bass)
  const allDb = spanDb(freq, layout.all)
  const loudest = Math.max(...raw)
  const sounding = loudest > SILENCE_DB
  if (sounding) s.quietSince = NaN
  else if (Number.isNaN(s.quietSince)) s.quietSince = now
  const silent = !sounding && now - s.quietSince >= SILENT_MS

  // Gain automatique : pic glissant qui redescend lentement, jamais sous le plancher
  s.peak = Math.max(loudest, s.peak - PEAK_FALL * dt, FLOOR_DB)
  const norm = (db: number): number => clamp01((db - s.peak + SPAN_DB) / SPAN_DB)

  let sum = 0
  for (let i = 0; i < GROOVE_BANDS; i++) {
    const target = norm(raw[i] ?? MIN_DB)
    sum += target
    const cur = s.bands[i] ?? 0
    s.bands[i] = ease(cur, target, dt, target > cur ? ATTACK_S : RELEASE_S)
  }
  const levelNow = sum / GROOVE_BANDS
  s.level = ease(s.level, levelNow, dt, levelNow > s.level ? ATTACK_S : RELEASE_S)
  const bassNow = norm(bassDb)
  s.bass = bassNow > s.bass ? bassNow : ease(s.bass, bassNow, dt, BASS_RELEASE_S)

  // Battement : la montée des basses (sur ≈ 70 ms) dépasse moyenne + k·écart-type des montées
  let beat = false
  if (sounding) {
    let low = bassDb
    for (const [t, db] of s.recent) if (now - t <= RISE_MS && db < low) low = db
    s.recent.push([now, bassDb])
    while (s.recent.length && now - (s.recent[0]?.[0] ?? now) > RISE_MS) s.recent.shift()
    const rise = bassDb - low
    const threshold = Math.max(s.mean + BEAT_K * Math.sqrt(s.variance), BEAT_MIN_DB)
    if (s.armed && rise > threshold && bassNow >= BEAT_LEVEL && now - s.lastBeat >= BEAT_GAP_MS) {
      beat = true
      s.armed = false
      if (now - s.lastBeat > TEMPO_RESET_MS) s.times = []
      s.times.push(now)
      while ((s.times[0] ?? now) < now - TEMPO_WINDOW_MS) s.times.shift()
      s.beatMs = estimateBeat(s.times, s.beatMs) ?? s.beatMs
      s.lastBeat = now
      s.count++
      s.strength = clamp01(rise / STRONG_DB) * 0.5 + bassNow * 0.5
      s.vigor += (s.strength - s.vigor) * 0.25
    } else if (rise < threshold * BEAT_REARM) s.armed = true
    // Moyenne et variance glissantes (exponentielles) des montées
    const a = 1 - Math.exp(-dt / STATS_S)
    const d = rise - s.mean
    s.mean += a * d
    s.variance = (1 - a) * (s.variance + a * d * d)
  } else s.recent = []
  if (now - s.lastBeat > 2 * s.beatMs) s.vigor = ease(s.vigor, 0, dt, 2)

  // Drop : battement alors que l'énergie courte dépasse nettement la longue
  const energy = Math.max(allDb, MIN_DB + 10)
  if (Number.isNaN(s.short)) s.short = s.long = energy
  s.short = ease(s.short, energy, dt, SHORT_S)
  // Énergie longue : apprend vite un passage calme, oublie lentement un passage fort
  const longTau = s.warm < DROP_WARM_MS ? SHORT_S * 4 : energy < s.long ? LONG_FALL_S : LONG_S
  s.long = ease(s.long, energy, dt, longTau)
  s.warm = silent ? 0 : s.warm + dt * 1000
  const drop =
    beat &&
    s.bass >= DROP_BASS &&
    s.warm >= DROP_WARM_MS &&
    s.short - s.long >= DROP_DB &&
    now - s.lastDrop >= DROP_GAP_MS
  if (drop) s.lastDrop = now

  // Humeur : tempo et énergie (remplissage du spectre + vigueur des battements)
  s.fullness = ease(s.fullness, silent ? 0 : levelNow, dt, MOOD_S)
  const candidate = pickMood(s, now, silent)
  if (candidate !== s.candidate) {
    s.candidate = candidate
    s.candidateSince = now
  }
  if (
    candidate !== s.mood &&
    now - s.candidateSince >= MOOD_HOLD_MS &&
    now - s.moodSince >= MOOD_GAP_MS
  ) {
    s.mood = candidate
    s.moodSince = now
  }

  return {
    level: s.level,
    bass: s.bass,
    bands: s.bands.slice(),
    beat,
    strength: s.strength,
    beatMs: s.beatMs,
    phase: Number.isFinite(s.lastBeat) ? Math.min(1, (now - s.lastBeat) / s.beatMs) : 1,
    count: s.count,
    drop,
    mood: s.mood,
    silent
  }
}
