// Données d'un widget de musique, communes aux designs « Sobre » et « Adapté » : morceau en cours
// relu chaque seconde fenêtre visible, file de YT Music si la vue l'affiche, couleurs de la
// pochette (halo, teinte du widget, accent et verre de l'app en option). À créer pendant l'initialisation du composant.
import { untrack } from 'svelte'
import type { MusicCommand, MusicQueueItem, MusicService, MusicState } from '../../../shared/api'
import { borrowAccent, borrowTint } from '../../theme/apply.svelte'
import { app } from '../../state.svelte'
import { pollWhileVisible } from '../poll.svelte'
import { coverColors, type CoverColors } from './cover'

const SAMPLE = 48 // côté (px) de la pochette réduite dont on lit les pixels
const MAX_CACHED = 30
const JUMP_S = 3
// Couleurs déjà calculées, par pochette (plusieurs widgets, morceau rejoué). Registre interne,
// jamais affiché : pas besoin d'une SvelteMap.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const cache = new Map<string, Promise<CoverColors | null>>()

// Clé courte d'une pochette (data URL de plusieurs centaines de Ko) : longueur + fin du texte.
// ponytail: collision possible mais sans effet grave (couleurs d'une autre pochette).
const coverKey = (src: string): string => `${src.length}:${src.slice(-96)}`

// Pixels de la pochette réduite à 48 × 48 px (data URL : le canvas reste lisible malgré la CSP).
async function readCover(src: string): Promise<CoverColors | null> {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = new OffscreenCanvas(SAMPLE, SAMPLE)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(image, 0, 0, SAMPLE, SAMPLE)
  return coverColors(context.getImageData(0, 0, SAMPLE, SAMPLE).data)
}

function cachedCover(src: string): Promise<CoverColors | null> {
  const key = coverKey(src)
  let colors = cache.get(key)
  if (!colors) {
    colors = readCover(src).catch(() => null) // image illisible : pas de couleurs
    cache.set(key, colors)
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string)
  }
  return colors
}

export class MusicSource {
  music = $state.raw<MusicState>()
  track = $derived(this.music?.track ?? null)
  // Morceau relu chaque seconde (objet neuf) : ces deux-là ne changent qu'avec le morceau.
  private artwork = $derived(this.track?.artwork ?? '')
  private playing = $derived(this.track?.playing ?? false)
  queue = $state.raw<MusicQueueItem[]>([])
  // Saut dans le morceau (clic sur la barre, titre suivant) : la progression glisse jusqu'à sa
  // place. Une seconde de plus = un pixel : posée d'un coup, sinon la fenêtre serait redessinée à
  // la fréquence de l'écran presque la moitié du temps.
  jumped = $state(false)
  wantQueue = $state(false) // la vue affiche « À suivre » (YT Music seulement)
  colors = $state.raw<CoverColors | null>(null) // couleurs de la pochette (lib/music/cover.ts)
  tint = $derived(this.colors?.average ?? '') // couleur moyenne de la pochette
  accent = $derived(this.colors?.vibrant ?? null) // couleur vive de la pochette ; null : grise

  constructor(
    readonly service: MusicService,
    borrow: () => boolean // réglage « accent de l'app pris sur la pochette »
  ) {
    pollWhileVisible(this.read, 1_000)
    pollWhileVisible(this.readQueue, 3_000)
    $effect(() => {
      // untrack : relancé quand la file apparaît, pas à chaque lecture du morceau.
      if (this.wantQueue) untrack(() => void this.readQueue())
    })
    $effect(() => {
      const src = this.artwork
      if (!src) return
      let current = true // faux si la pochette a encore changé pendant la lecture
      void cachedCover(src).then((colors) => current && (this.colors = colors))
      return () => {
        current = false
      }
    })
    $effect(() => {
      if (!borrow() || !this.playing || !this.accent) return
      borrowAccent(this.accent)
      return () => borrowAccent(null)
    })
    // Réglage « Teinter Photon selon la musique » : le verre prend la teinte de la pochette.
    $effect(() => {
      const glass = this.colors?.glass
      if (!app.theme.musicTint || !this.playing || !glass) return
      borrowTint(glass, this)
      return () => borrowTint(null, this)
    })
  }

  read = async (): Promise<void> => {
    const before = this.track?.time ?? 0
    this.music = await window.photon.music(this.service)
    this.jumped = Math.abs((this.track?.time ?? 0) - before) > JUMP_S
  }

  readQueue = async (): Promise<void> => {
    if (this.service !== 'ytmusic') return // seul YT Music expose sa file
    this.queue = this.wantQueue && this.music?.ready ? await window.photon.musicQueue() : []
  }

  async control(command: MusicCommand): Promise<void> {
    await window.photon.musicControl(this.service, command)
    setTimeout(() => void this.read(), 250) // le service met son état à jour après le clic
  }

  async seek(seconds: number): Promise<void> {
    await window.photon.musicSeek(this.service, seconds)
    await this.read()
  }

  async play(id: string): Promise<void> {
    await window.photon.musicPlay(id)
    setTimeout(() => void Promise.all([this.read(), this.readQueue()]), 400)
  }

  open(): void {
    window.photon.musicOpen(this.service)
  }
}

export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// Position cliquée sur une barre, de 0 à 1.
export const ratioAt = (event: MouseEvent): number => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
}
