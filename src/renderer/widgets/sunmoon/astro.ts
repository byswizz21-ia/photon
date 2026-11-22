// Soleil et lune, calcul local (aucun réseau). Soleil et illumination de la lune : formules de
// SunCalc (V. Agafonkin, BSD), précises à la minute. Pleine lune : algorithme des phases de Meeus
// (Astronomical Algorithms, chap. 49), termes principaux, précis à la minute.

const RAD = Math.PI / 180
const DAY_MS = 86_400_000
const J1970 = 2440588
const J2000 = 2451545
const OBLIQUITY = RAD * 23.4397

const toDays = (ms: number): number => ms / DAY_MS - 0.5 + J1970 - J2000
const fromJulian = (j: number): number => (j + 0.5 - J1970) * DAY_MS

const declination = (l: number, b: number): number =>
  Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l))
const rightAscension = (l: number, b: number): number =>
  Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l))

const solarMeanAnomaly = (d: number): number => RAD * (357.5291 + 0.98560028 * d)
function eclipticLongitude(m: number): number {
  const center = RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m))
  return m + center + RAD * 102.9372 + Math.PI
}

const J0 = 0.0009
const approxTransit = (ht: number, lw: number, n: number): number =>
  J0 + (ht + lw) / (2 * Math.PI) + n
const solarTransitJ = (ds: number, m: number, l: number): number =>
  J2000 + ds + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * l)

// Hauteur du soleil (radians) à l'instant `ms` (SunCalc getPosition).
function sunAltitude(ms: number, lat: number, lng: number): number {
  const d = toDays(ms)
  const l = eclipticLongitude(solarMeanAnomaly(d))
  const dec = declination(l, 0)
  const hour = RAD * (280.16 + 360.9856235 * d) + RAD * lng - rightAscension(l, 0)
  const phi = RAD * lat
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hour))
}

// Affine une estimation : la déclinaison du midi ne vaut pas pour le matin ni le soir (jusqu'à
// 2 min d'écart en été). Méthode de la sécante sur la hauteur, 3 tours suffisent.
function refine(estimate: number, h: number, lat: number, lng: number): number {
  const f = (t: number): number => sunAltitude(t, lat, lng) - h * RAD
  let [a, b] = [estimate - 5 * 60_000, estimate + 5 * 60_000]
  for (let i = 0; i < 3; i++) {
    const [fa, fb] = [f(a), f(b)]
    if (fa === fb) break
    ;[a, b] = [b, b - (fb * (b - a)) / (fb - fa)]
  }
  return Number.isFinite(b) && Math.abs(b - estimate) < 30 * 60_000 ? b : estimate
}

export interface SunDay {
  noon: number // ms
  // null : le soleil ne passe pas cette hauteur ce jour-là (été ou hiver polaire)
  rise: number | null
  set: number | null
  goldenMorningEnd: number | null // soleil à 6° le matin
  goldenEvening: number | null // soleil à 6° le soir
  polar: 'day' | 'night' | null // jour ou nuit polaire
}

// Jour solaire autour de l'instant `at` (le passage au méridien le plus proche) : le prendre vers
// midi local pour avoir les heures « du jour ».
export function sunDay(at: number, lat: number, lng: number): SunDay {
  const lw = RAD * -lng
  const phi = RAD * lat
  const d = toDays(at)
  const n = Math.round(d - J0 - lw / (2 * Math.PI))
  const ds = approxTransit(0, lw, n)
  const m = solarMeanAnomaly(ds)
  const l = eclipticLongitude(m)
  const dec = declination(l, 0)
  const noonJ = solarTransitJ(ds, m, l)

  // Lever et coucher à la hauteur h ; null si le soleil reste au-dessus ou en dessous.
  const pair = (h: number): [number, number] | null => {
    const cos =
      (Math.sin(h * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec))
    if (cos < -1 || cos > 1) return null
    const setJ = solarTransitJ(approxTransit(Math.acos(cos), lw, n), m, l)
    return [
      refine(fromJulian(noonJ - (setJ - noonJ)), h, lat, lng),
      refine(fromJulian(setJ), h, lat, lng)
    ]
  }
  const horizon = pair(-0.833) // réfraction et rayon du disque
  const golden = pair(6)
  // Sans lever : jour polaire si le soleil est haut à midi.
  const noonAltitude = 90 - Math.abs(lat - dec / RAD)
  return {
    noon: fromJulian(noonJ),
    rise: horizon?.[0] ?? null,
    set: horizon?.[1] ?? null,
    goldenMorningEnd: golden?.[0] ?? null,
    goldenEvening: golden?.[1] ?? null,
    polar: horizon ? null : noonAltitude > 0 ? 'day' : 'night'
  }
}

// Durée du jour en ms (jour polaire : 24 h, nuit polaire : 0).
export const dayLength = (day: SunDay): number =>
  day.rise !== null && day.set !== null ? day.set - day.rise : day.polar === 'day' ? DAY_MS : 0

// Illumination de la lune : fraction éclairée (0 à 1) et phase (0 nouvelle, 0,5 pleine, vers 1).
export function moonIllumination(at: number): { fraction: number; phase: number } {
  const d = toDays(at)
  const sm = solarMeanAnomaly(d)
  const sl = eclipticLongitude(sm)
  const sunDec = declination(sl, 0)
  const sunRa = rightAscension(sl, 0)

  const ml = RAD * (218.316 + 13.176396 * d)
  const mm = RAD * (134.963 + 13.064993 * d)
  const mf = RAD * (93.272 + 13.22935 * d)
  const lon = ml + RAD * 6.289 * Math.sin(mm)
  const lat = RAD * 5.128 * Math.sin(mf)
  const moonDec = declination(lon, lat)
  const moonRa = rightAscension(lon, lat)
  const moonDist = 385001 - 20905 * Math.cos(mm)

  const sunDist = 149598000
  const phi = Math.acos(
    Math.sin(sunDec) * Math.sin(moonDec) +
      Math.cos(sunDec) * Math.cos(moonDec) * Math.cos(sunRa - moonRa)
  )
  const inc = Math.atan2(sunDist * Math.sin(phi), moonDist - sunDist * Math.cos(phi))
  const angle = Math.atan2(
    Math.cos(sunDec) * Math.sin(sunRa - moonRa),
    Math.sin(sunDec) * Math.cos(moonDec) -
      Math.cos(sunDec) * Math.sin(moonDec) * Math.cos(sunRa - moonRa)
  )
  return {
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI
  }
}

// Instant (ms, UTC) de la pleine lune n° k (k entier ; k = 0 : janvier 2000). Meeus 49.1 à 49.4.
export function fullMoonAt(k: number): number {
  const kk = k + 0.5
  const t = kk / 1236.85
  const sin = Math.sin
  const jde =
    2451550.09766 +
    29.530588861 * kk +
    0.00015437 * t * t -
    0.00000015 * t ** 3 +
    0.00000000073 * t ** 4
  const e = 1 - 0.002516 * t - 0.0000074 * t * t
  const m = RAD * (2.5534 + 29.1053567 * kk - 0.0000014 * t * t - 0.00000011 * t ** 3)
  const mp =
    RAD *
    (201.5643 + 385.81693528 * kk + 0.0107582 * t * t + 0.00001238 * t ** 3 - 0.000000058 * t ** 4)
  const f =
    RAD *
    (160.7108 + 390.67050284 * kk - 0.0016118 * t * t - 0.00000227 * t ** 3 + 0.000000011 * t ** 4)
  const om = RAD * (124.7746 - 1.56375588 * kk + 0.0020672 * t * t + 0.00000215 * t ** 3)
  const correction =
    -0.40614 * sin(mp) +
    0.17302 * e * sin(m) +
    0.01614 * sin(2 * mp) +
    0.01043 * sin(2 * f) +
    0.00734 * e * sin(mp - m) -
    0.00515 * e * sin(mp + m) +
    0.00209 * e * e * sin(2 * m) -
    0.00111 * sin(mp - 2 * f) -
    0.00057 * sin(mp + 2 * f) +
    0.00056 * e * sin(2 * mp + m) -
    0.00042 * sin(3 * mp) +
    0.00042 * e * sin(m + 2 * f) +
    0.00038 * e * sin(m - 2 * f) -
    0.00024 * e * sin(2 * mp - m) -
    0.00017 * sin(om) -
    0.00007 * sin(mp + 2 * m) +
    0.00004 * sin(2 * mp - 2 * f) +
    0.00004 * sin(3 * m) +
    0.00003 * sin(mp + m - 2 * f) +
    0.00003 * sin(2 * mp + 2 * f) -
    0.00003 * sin(mp + m + 2 * f) +
    0.00003 * sin(mp - m + 2 * f) -
    0.00002 * sin(mp - m - 2 * f) -
    0.00002 * sin(3 * mp + m) +
    0.00002 * sin(4 * mp)
  const DELTA_T = 69 / 86_400 // temps terrestre → temps universel (≈ 69 s dans les années 2020)
  return fromJulian(jde + correction - DELTA_T)
}

// Prochaine pleine lune après `at`.
export function nextFullMoon(at: number): number {
  const year = 2000 + (at - Date.UTC(2000, 0, 6)) / (365.25 * DAY_MS)
  let k = Math.floor((year - 2000) * 12.3685) - 2
  while (fullMoonAt(k) <= at) k++
  return fullMoonAt(k)
}

// Nom de la phase (hémisphère nord) d'après la phase de moonIllumination.
export function phaseName(phase: number): string {
  const DAY = 1 / 29.53
  if (phase < DAY || phase > 1 - DAY) return 'Nouvelle lune'
  if (Math.abs(phase - 0.5) < DAY) return 'Pleine lune'
  if (Math.abs(phase - 0.25) < DAY) return 'Premier quartier'
  if (Math.abs(phase - 0.75) < DAY) return 'Dernier quartier'
  if (phase < 0.25) return 'Premier croissant'
  if (phase < 0.5) return 'Gibbeuse croissante'
  if (phase < 0.75) return 'Gibbeuse décroissante'
  return 'Dernier croissant'
}
