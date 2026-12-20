// Qualité de l'air et pollens (widget Qualité de l'air) : Open-Meteo Air Quality (CAMS, gratuit,
// sans clé), pour la ville du widget ou celle du widget Météo. Lus en fond toutes les heures.
import type { AirQuality } from '../shared/api'
import { backgroundFeed, FeedError } from './feeds'
import { getJson, num, obj, str } from './web'
import { locate, weatherCity } from './weather'

const EVERY_MS = 60 * 60_000
const POLLENS = ['alder', 'birch', 'grass', 'mugwort', 'olive', 'ragweed'] as const
const FIELDS = [
  'european_aqi',
  'pm2_5',
  'pm10',
  'ozone',
  'nitrogen_dioxide',
  ...POLLENS.map((p) => `${p}_pollen`)
]

// Réponse « current » → mesure ; heure locale de la ville comme la météo.
export function parseAir(json: unknown, place: string): AirQuality {
  const root = obj(json)
  const current = obj(root['current'])
  const offset = num(root['utc_offset_seconds']) ?? 0
  const time = Date.parse(`${str(current['time'])}Z`) - offset * 1000
  return {
    place,
    time: Number.isFinite(time) ? time : Date.now(),
    aqi: num(current['european_aqi']),
    pm25: num(current['pm2_5']),
    pm10: num(current['pm10']),
    ozone: num(current['ozone']),
    no2: num(current['nitrogen_dioxide']),
    pollens: Object.fromEntries(POLLENS.map((p) => [p, num(current[`${p}_pollen`])]))
  }
}

const feed = backgroundFeed<AirQuality>({
  type: 'airquality',
  key: (settings) => weatherCity(settings['city']),
  load: async (city) => {
    const place = await locate(city)
    if (!place) throw new FeedError('Ville introuvable')
    const url =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}` +
      `&longitude=${place.longitude}&current=${FIELDS.join(',')}&timezone=auto`
    return [parseAir(await getJson(url), place.name)]
  },
  every: () => EVERY_MS
})

export const airQuality = feed.read
