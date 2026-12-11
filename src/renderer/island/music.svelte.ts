// Îlot qui vit avec la musique : teinte de la pochette posée en variables CSS sur la racine
// (--island-tint, --island-ink, --island-glass, --island-wave-color) et ligne de paroles en cours,
// calculée avec l'horloge de la fenêtre (recalée à chaque tour de 2 s de src/main/island.ts).
// À appeler pendant l'initialisation de Island.svelte.
import type { IslandView } from '../../shared/island'
import { lyricAt, lyricsPosition } from '../../shared/islandLyrics'
import { coverColors, type CoverColors } from '../lib/music/cover'
import { tintVars } from './tint'

const LYRICS_TICK_MS = 250

// Pixels de la pochette réduite (data URL : lisible malgré la CSP de island.html).
async function readCover(src: string): Promise<CoverColors | null> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(image, 0, 0)
  return coverColors(context.getImageData(0, 0, canvas.width, canvas.height).data)
}

export function islandMusic(view: () => IslandView | null): { tinted: boolean; line: string } {
  let colors = $state.raw<CoverColors | null>(null)
  let now = $state(Date.now())
  // Teinte posée pendant la lecture seulement, et si la pochette a une couleur vive.
  const tinted = $derived(view()?.music?.playing === true && !!colors?.vibrant)
  // Ligne en cours ; '' : pas de paroles, intro, ou paroles coupées.
  const line = $derived.by(() => {
    const lyrics = view()?.lyrics
    return lyrics ? lyricAt(lyrics.lines, lyricsPosition(lyrics, now)) : ''
  })

  $effect(() => {
    const src = view()?.cover ?? ''
    let current = true // faux si la pochette a encore changé pendant la lecture
    if (!src) colors = null
    else
      void readCover(src)
        .catch(() => null)
        .then((next) => current && (colors = next))
    return () => {
      current = false
    }
  })
  $effect(() => {
    const style = document.documentElement.style
    for (const [name, value] of Object.entries(tintVars(tinted ? colors : null)))
      style.setProperty(name, value)
  })
  // Horloge des paroles : seulement pendant la lecture, fenêtre visible.
  $effect(() => {
    const lyrics = view()?.lyrics
    if (!lyrics?.at || document.visibilityState === 'hidden') return
    now = Date.now()
    const timer = setInterval(() => (now = Date.now()), LYRICS_TICK_MS)
    return () => clearInterval(timer)
  })

  return {
    get tinted() {
      return tinted
    },
    get line() {
      return line
    }
  }
}
