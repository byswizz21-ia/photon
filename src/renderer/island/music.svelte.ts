// Îlot qui vit avec la musique : teinte et palette de la pochette posées en variables CSS sur la
// racine (--island-tint, --island-ink, --island-glass, --island-wave-color, --island-palette-1..4),
// couleurs du fond « aurora » (palette) et ligne de paroles en cours,
// calculée avec l'horloge de la fenêtre (recalée par src/main/island.ts si elle dérive).
// À appeler pendant l'initialisation de Island.svelte.
import type { IslandView } from '../../shared/island'
import { lyricAt, lyricsPosition } from '../../shared/islandLyrics'
import { coverColors, type CoverColors } from '../lib/music/cover'
import { coverPalette, type CoverPalette } from './palette'
import { tintVars } from './tint'

interface Cover {
  colors: CoverColors
  palette: CoverPalette | null
}

// Pixels de la pochette réduite (data URL : lisible malgré la CSP de island.html).
async function readCover(src: string): Promise<Cover | null> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(image, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  return { colors: coverColors(pixels), palette: coverPalette(pixels) }
}

export function islandMusic(view: () => IslandView | null): {
  tinted: boolean
  palette: string[] | null
  line: string
} {
  let cover = $state.raw<Cover | null>(null)
  let now = $state(Date.now())
  // Teinte posée pendant la lecture seulement, et si la pochette a une couleur vive.
  const tinted = $derived(view()?.music?.playing === true && !!cover?.colors.vibrant)
  // Taches du fond : pendant la lecture seulement (null : fond effacé, animation arrêtée).
  const palette = $derived(tinted ? (cover?.palette?.deep ?? null) : null)
  // Ligne en cours ; '' : pas de paroles, intro, ou paroles coupées.
  const line = $derived.by(() => {
    const lyrics = view()?.lyrics
    return lyrics ? lyricAt(lyrics.lines, lyricsPosition(lyrics, now)) : ''
  })

  $effect(() => {
    const src = view()?.cover ?? ''
    let current = true // faux si la pochette a encore changé pendant la lecture
    if (!src) cover = null
    else
      void readCover(src)
        .catch(() => null)
        .then((next) => current && (cover = next))
    return () => {
      current = false
    }
  })
  $effect(() => {
    const style = document.documentElement.style
    const vars = tinted ? tintVars(cover?.colors ?? null, cover?.palette) : tintVars(null)
    for (const [name, value] of Object.entries(vars)) style.setProperty(name, value)
  })
  // Horloge des paroles : pendant la lecture, un réveil par ligne.
  $effect(() => {
    const lyrics = view()?.lyrics
    if (!lyrics?.at) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = (): void => {
      now = Date.now()
      const at = lyricsPosition(lyrics, now)
      const next = lyrics.lines.find((line) => line.time > at)
      if (next) timer = setTimeout(tick, (next.time - at) * 1000 + 5)
    }
    tick()
    return () => clearTimeout(timer)
  })

  return {
    get tinted() {
      return tinted
    },
    get palette() {
      return palette
    },
    get line() {
      return line
    }
  }
}
