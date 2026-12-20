// Verre de l'îlot : ce qu'il y a derrière la fenêtre (fond d'écran, ou écran filmé en mode live),
// flouté et saturé, posé en --island-glass-backdrop sur la racine. Chaque surface de verre
// (classe .glass-surface, glass.css) l'affiche calée sur l'écran grâce à l'action `glass`, qui
// lui donne sa position dans la fenêtre (--glass-x, --glass-y). Image au quart de la résolution,
// redessinée seulement quand la fenêtre bouge, quand le fond d'écran change, ou 4 fois par
// seconde en mode live (fenêtre visible seulement).
import { brightness, LIGHT_BACKDROP, sourceCrop, type GlassPlace } from '../../shared/glass'

const SCALE = 0.25 // le flou efface les détails : un quart des pixels suffit
const MARGIN = 64 // DIP lus autour de la fenêtre : le flou des bords prend la vraie couleur voisine
const LIVE_FPS = 4 // le fond bouge peu ; une fenêtre déplacée derrière suit à 4 images/s
const BACKDROP = '--island-glass-backdrop'

interface Source {
  image: CanvasImageSource
  width: number
  height: number
  cover: boolean // fond d'écran « Remplir » : proportions gardées
}

const root = document.documentElement
const sharp = document.createElement('canvas') // zone + marge, nette
const blurred = document.createElement('canvas') // zone seule, floutée
let place: GlassPlace | null = null
let wallpaper: { date: number; source: Source | null } = { date: -1, source: null }
let live: { display: number; stop: () => void } | null = null
let painted = ''
let generation = 0 // une capture ou une image arrivée trop tard est ignorée

function paint(source: Source | null): void {
  const area = place && {
    x: place.window.x - MARGIN,
    y: place.window.y - MARGIN,
    width: place.window.width + 2 * MARGIN,
    height: place.window.height + 2 * MARGIN
  }
  const crop =
    place && area && source?.width ? sourceCrop(source, place.display, area, source.cover) : null
  if (!place || !area || !source || !crop) {
    if (painted) root.style.removeProperty(BACKDROP) // repli : verre plein (glass.css)
    painted = ''
    delete root.dataset.backdrop
    return
  }
  sharp.width = Math.ceil(area.width * SCALE)
  sharp.height = Math.ceil(area.height * SCALE)
  const s = sharp.getContext('2d', { willReadFrequently: true })
  const b = blurred.getContext('2d')
  if (!s || !b) return
  const { sx, sy, sw, sh, dx, dy, dw, dh } = crop
  // Étirée sur toute la zone d'abord : un bord d'écran (îlot collé en haut) reste coloré au flou.
  s.drawImage(source.image, sx, sy, sw, sh, 0, 0, sharp.width, sharp.height)
  s.drawImage(source.image, sx, sy, sw, sh, dx * SCALE, dy * SCALE, dw * SCALE, dh * SCALE)
  // Fond clair ou sombre derrière la fenêtre : verre et texte du dock s'y adaptent (tokens.css).
  const { data } = s.getImageData(0, 0, sharp.width, sharp.height)
  root.dataset.backdrop = brightness(data) > LIGHT_BACKDROP ? 'light' : 'dark'
  blurred.width = Math.ceil(place.window.width * SCALE)
  blurred.height = Math.ceil(place.window.height * SCALE)
  b.filter = getComputedStyle(root).getPropertyValue('--island-glass-filter').trim() || 'none'
  b.drawImage(sharp, -MARGIN * SCALE, -MARGIN * SCALE)
  const url = blurred.toDataURL('image/jpeg', 0.9)
  if (url === painted) return
  painted = url
  root.style.setProperty(BACKDROP, `url("${url}")`)
}

async function loadWallpaper(date: number): Promise<void> {
  const run = ++generation
  wallpaper = { date, source: null }
  if (!date) return paint(null) // fond uni : pas d'image
  const image = new Image()
  image.crossOrigin = 'anonymous' // photon:// envoie les en-têtes CORS : le canvas reste lisible
  image.src = `photon://wallpaper?v=${date}`
  const ok = await image.decode().then(
    () => true,
    () => false
  )
  if (run !== generation) return
  wallpaper.source = ok
    ? { image, width: image.naturalWidth, height: image.naturalHeight, cover: true }
    : null
  paint(wallpaper.source)
}

// Capture de l'écran de la fenêtre (src/main/backdrop.ts) ; la fenêtre s'en exclut elle-même.
async function startLive(display: number): Promise<void> {
  stopLive()
  const run = ++generation
  let timer: ReturnType<typeof setInterval> | undefined
  let stream: MediaStream | null = null
  const video = document.createElement('video')
  live = {
    display,
    stop: () => {
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    }
  }
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { max: LIVE_FPS } },
      audio: false
    })
    if (run !== generation) return void stream.getTracks().forEach((t) => t.stop())
    video.muted = true
    video.srcObject = stream
    await video.play()
    const frame = (): void =>
      paint({ image: video, width: video.videoWidth, height: video.videoHeight, cover: false })
    frame()
    timer = setInterval(frame, 1000 / LIVE_FPS)
  } catch (error) {
    console.warn('[photon] verre de l’îlot : capture refusée', error)
  }
}

function stopLive(): void {
  live?.stop()
  live = null
}

// Nouvelle place ou fenêtre réaffichée : bonne source, puis image refaite.
function sync(): void {
  if (!place) return
  if (place.mode === 'live') {
    wallpaper.date = -1 // retour au fond d'écran : relu
    const visible = document.visibilityState === 'visible'
    if (!visible) stopLive()
    else if (live?.display !== place.display.id) void startLive(place.display.id)
    return
  }
  stopLive()
  if (wallpaper.date !== place.wallpaper) void loadWallpaper(place.wallpaper)
  else paint(wallpaper.source)
}

export function startGlass(): void {
  window.island.onGlass((next) => {
    place = next
    sync()
  })
  // Cachée (plein écran, Photon ouvert) : plus rien de filmé ; l'image reste pour le retour.
  document.addEventListener('visibilitychange', sync)
}

// --- Action : cale l'image sur une surface ---
// Position dans la fenêtre sans les transform (offsetLeft) : l'image suit la surface quand elle
// s'anime. Toutes recalculées quand l'une change de taille (voisines dans une barre).
const surfaces = new Set<HTMLElement>()
const relocate = (): void => surfaces.forEach(locate)
const resized = new ResizeObserver(relocate)
window.addEventListener('resize', relocate)

function locate(node: HTMLElement): void {
  let x = node.clientLeft
  let y = node.clientTop
  for (let el: Element | null = node; el instanceof HTMLElement; el = el.offsetParent) {
    x += el.offsetLeft
    y += el.offsetTop
  }
  node.style.setProperty('--glass-x', `${-x}px`)
  node.style.setProperty('--glass-y', `${-y}px`)
}

export function glass(node: HTMLElement): { destroy(): void } {
  surfaces.add(node)
  resized.observe(node)
  locate(node)
  return {
    destroy() {
      surfaces.delete(node)
      resized.unobserve(node)
    }
  }
}
