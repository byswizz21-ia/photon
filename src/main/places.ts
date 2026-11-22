// Coordonnées de la ville d'un widget (Soleil et lune : calcul local, aucun réseau ensuite) : la
// sienne ou celle du widget Météo, géocodée en fond une seule fois par ville (cache de weather.ts).
import type { GeoPlace } from '../shared/api'
import { backgroundFeed, FeedError } from './feeds'
import { locate, weatherCity } from './weather'

const EVERY_MS = 24 * 60 * 60_000

const feed = backgroundFeed<GeoPlace>({
  type: 'sunmoon',
  key: (settings) => weatherCity(settings['city']),
  load: async (city) => {
    const place = await locate(city)
    if (!place) throw new FeedError('Ville introuvable')
    return [place]
  },
  every: () => EVERY_MS
})

export const place = feed.read
