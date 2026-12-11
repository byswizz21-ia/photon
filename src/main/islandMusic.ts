// Îlot qui vit avec la musique (src/main/island.ts) : pochette réduite pour sa teinte (calculée
// dans la fenêtre de l'îlot, lib/music/cover.ts) et paroles en direct. Plus un faux morceau pour
// le menu Debug, sans dépendre de la musique en cours.
import { nativeImage } from 'electron'
import type { LyricLine, MusicService, MusicTrack } from '../shared/api'
import type { IslandView } from '../shared/island'
import { islandLyricsOn } from '../shared/islandLyrics'
import { data } from './data'
import { lyrics } from './lyrics'

const THUMB = 32 // px : assez pour la teinte, quelques Ko par tour au lieu de la pochette entière

// Dernière pochette réduite (une seule : elle ne change qu'avec le morceau).
let thumb = { key: '', data: '' }
// Paroles du morceau en cours ; null : pas (encore) trouvées.
let words = { key: '', lines: null as LyricLine[] | null }

function thumbnail(artwork: string): string {
  const key = `${artwork.length}:${artwork.slice(-96)}`
  if (key !== thumb.key) {
    const image = nativeImage.createFromDataURL(artwork)
    const small = image.isEmpty()
      ? ''
      : image.resize({ width: THUMB, height: THUMB, quality: 'good' }).toDataURL()
    thumb = { key, data: small }
  }
  return thumb.data
}

// Demandées une fois par morceau, en fond : la réponse arrive au tour suivant (2 s au plus).
function lyricLines(track: MusicTrack): LyricLine[] | null {
  const key = `${track.artist}\n${track.title}\n${Math.round(track.duration)}`
  if (key !== words.key) {
    const entry: typeof words = { key, lines: null }
    words = entry
    void lyrics(track.title, track.artist, track.duration).then((lines) => (entry.lines = lines))
  }
  return words.lines
}

export function islandMusic(
  track: MusicTrack | null,
  service: MusicService | null
): Pick<IslandView, 'cover' | 'lyrics'> {
  const { cover, lyrics: setting } = data.settings.island
  if (!track) return { cover: '', lyrics: null }
  const fake = simulation?.track === track
  const on = fake ? setting !== 'off' : islandLyricsOn(setting, service, data.profile.widgets)
  // Réglage coupé : aucun appel réseau.
  const lines = on ? (fake ? FAKE_LINES : lyricLines(track)) : null
  return {
    cover: cover && track.artwork ? thumbnail(track.artwork) : '',
    lyrics: lines?.length ? { lines, time: track.time, at: track.playing ? Date.now() : 0 } : null
  }
}

// --- Debug : faux morceau (pochette dessinée ici, paroles inventées) ---
const FAKE_DURATION = 48 // s, rejoué en boucle
const FAKE_LINES: LyricLine[] = [
  'On allume la ville en rentrant',
  'Les néons dansent sur le pare-brise',
  'Le son monte, on baisse les vitres',
  'Et la nuit nous appartient',
  'Encore un tour avant le jour',
  'On garde le rythme jusqu’au bout',
  'La radio chante plus fort que nous',
  'Encore un tour, encore un tour'
].map((text, i) => ({ time: 3 + i * 5, text }))

// Deux pochettes de couleurs opposées : coucher de soleil (rose, orange) et forêt (vert vif, sapin).
const PALETTES: [string, string, [number, number, number], [number, number, number]][] = [
  ['Néons', 'Photon Debug', [255, 72, 128], [255, 170, 40]],
  ['Forêt', 'Photon Debug', [90, 230, 70], [10, 110, 70]]
]

let simulation: { track: MusicTrack; start: number } | null = null
let nextPalette = 0

// Dégradé en diagonale et disque clair : une vraie image (BGRA), pas une couleur unie.
function fakeCover([r1, g1, b1]: number[], [r2, g2, b2]: number[]): string {
  const size = 96
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size)
      const disc = Math.hypot(x - 62, y - 34) < 18 ? 0.45 : 0
      const mix = (a = 0, b = 0): number => Math.round((a + (b - a) * t) * (1 - disc) + 255 * disc)
      const i = (y * size + x) * 4
      pixels[i] = mix(b1, b2)
      pixels[i + 1] = mix(g1, g2)
      pixels[i + 2] = mix(r1, r2)
      pixels[i + 3] = 255
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size }).toDataURL()
}

// Chaque clic : morceau suivant (l'autre pochette), position remise au début.
export function simulateIslandMusic(): void {
  const [title, artist, from, to] = PALETTES[nextPalette++ % PALETTES.length]!
  simulation = {
    start: Date.now(),
    track: {
      title,
      artist,
      artwork: fakeCover(from, to),
      playing: true,
      time: 0,
      duration: FAKE_DURATION,
      canSeek: false,
      volume: -1,
      like: null,
      shuffle: null,
      repeat: null
    }
  }
}

export function stopIslandMusicSimulation(): void {
  simulation = null
}

// Faux morceau en cours (position à jour), ou null hors simulation.
export function simulatedTrack(): MusicTrack | null {
  if (!simulation) return null
  simulation.track.time = ((Date.now() - simulation.start) / 1000) % FAKE_DURATION
  return simulation.track
}
