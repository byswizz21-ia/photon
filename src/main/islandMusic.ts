// Îlot qui vit avec la musique (src/main/island.ts) : pochette réduite pour sa teinte (calculée
// dans la fenêtre de l'îlot, lib/music/cover.ts) et paroles en direct. Plus un faux morceau pour
// le menu Debug, sans dépendre de la musique en cours.
import { nativeImage } from 'electron'
import type { LyricLine, MusicService, MusicTrack } from '../shared/api'
import type { IslandView } from '../shared/island'
import { islandLyricsOn, steadyLyrics, type IslandLyrics } from '../shared/islandLyrics'
import { data } from './data'
import { lyrics } from './lyrics'

const THUMB = 80 // px : la teinte, et la pochette nette de l’îlot fusionné du dock (Goutte, Horizon)

// Dernière pochette réduite (une seule : elle ne change qu'avec le morceau).
let thumb = { key: '', data: '' }
// Paroles du morceau en cours ; null : pas (encore) trouvées.
let words = { key: '', lines: null as LyricLine[] | null }
let sung: IslandLyrics | null = null // dernières paroles envoyées, avec leur horloge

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
  const now = Date.now()
  sung = lines?.length
    ? steadyLyrics(sung, { lines, time: track.time, at: track.playing ? now : 0 }, now)
    : null
  return { cover: cover && track.artwork ? thumbnail(track.artwork) : '', lyrics: sung }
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

// Pochettes dessinées ici (aucune image protégée), pour juger la teinte et la palette : dégradés
// de couleurs opposées, une très multicolore, une presque d'une seule teinte (bleu nuit).
type Rgb = [number, number, number]
type Paint = (x: number, y: number) => Rgb // x, y de 0 à 1

const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
  [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb

// Dégradé en diagonale et disque clair.
const gradient =
  (from: Rgb, to: Rgb): Paint =>
  (x, y) => {
    const disc = Math.hypot(x - 0.65, y - 0.35) < 0.19 ? 0.45 : 0
    return mix(mix(from, to, (x + y) / 2), [255, 255, 255], disc)
  }

// Taches de couleur fondues les unes dans les autres (poids gaussiens).
const spots =
  (list: [x: number, y: number, color: Rgb][]): Paint =>
  (x, y) => {
    let [r, g, b, total] = [0, 0, 0, 0]
    for (const [sx, sy, [cr, cg, cb]] of list) {
      const w = Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / 0.03)
      ;[r, g, b, total] = [r + cr * w, g + cg * w, b + cb * w, total + w]
    }
    return [r / total, g / total, b / total]
  }

const COVERS: [title: string, paint: Paint][] = [
  ['Néons', gradient([255, 72, 128], [255, 170, 40])],
  ['Forêt', gradient([90, 230, 70], [10, 110, 70])],
  [
    'Arc-en-ciel',
    spots([
      [0.15, 0.2, [255, 50, 140]],
      [0.85, 0.15, [30, 210, 255]],
      [0.2, 0.85, [255, 205, 30]],
      [0.8, 0.8, [120, 60, 255]],
      [0.5, 0.5, [40, 230, 120]]
    ])
  ],
  ['Bleu nuit', gradient([12, 20, 48], [40, 70, 140])]
]

let simulation: { track: MusicTrack; start: number } | null = null
let nextCover = 0

// Une vraie image (BGRA), pas une couleur unie.
function fakeCover(paint: Paint): string {
  const size = 96
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = paint(x / size, y / size)
      const i = (y * size + x) * 4
      pixels[i] = Math.round(b)
      pixels[i + 1] = Math.round(g)
      pixels[i + 2] = Math.round(r)
      pixels[i + 3] = 255
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size }).toDataURL()
}

// Chaque clic : morceau suivant (pochette suivante), position remise au début.
export function simulateIslandMusic(): void {
  const [title, paint] = COVERS[nextCover++ % COVERS.length]!
  simulation = {
    start: Date.now(),
    track: {
      title,
      artist: 'Photon Debug',
      artwork: fakeCover(paint),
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
