<script lang="ts">
  // Flou réglable en mode fenêtre : capture de l'écran sous Photon (src/main/backdrop.ts), floutée
  // ici dans un petit canvas étiré sur la fenêtre. Le flou efface les détails : capture et dessin
  // sont réduits d'autant (jusqu'à 1/8), et aucun backdrop-filter ne refait tout le panneau à
  // chaque image. Montée seulement fenêtre visible. Avant la 1re image (≈ 250 ms), ou si la
  // capture est refusée, on voit l'acrylic de Windows.
  import { untrack } from 'svelte'
  import type { Placement } from '../../shared/api'
  import { LOOP_FPS, nextFrame } from '../lib/frames'
  import { backdropScale } from './backdropScale'

  let { place, display, blur }: { place: Placement; display: number; blur: number } = $props()

  const FPS = 15 // sous le flou et la teinte, plus d'images ne se voient pas

  let canvas: HTMLCanvasElement
  // Jamais affichée : seulement lue. MediaStreamTrackProcessor éviterait la balise, mais la mémoire
  // du process GPU gonfle alors de 10 Mo par seconde.
  const video = document.createElement('video')
  video.muted = true
  let ready = $state(false)
  let width = $state(window.innerWidth)
  let height = $state(window.innerHeight)
  const scale = $derived(backdropScale(blur))

  // Partie de l'écran sous la fenêtre, floutée. Étirée un peu trop large d'abord : au bord de
  // l'écran, le flou garde la couleur voisine au lieu de se fondre dans le vide.
  function draw(): void {
    const context = canvas.getContext('2d')
    if (!context || !video.videoWidth) return
    const w = Math.ceil(width / scale)
    const h = Math.ceil(height / scale)
    // Seulement si elle change : redonner sa taille à un canvas refait toute sa mise en page.
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    canvas.style.width = `${w * scale}px`
    canvas.style.height = `${h * scale}px`
    context.filter = `blur(${blur / scale}px)`
    context.imageSmoothingQuality = 'medium'
    for (const spread of [3 * blur, 0]) {
      context.drawImage(
        video,
        (place.x - spread) / scale,
        (place.y - spread) / scale,
        (place.width + 2 * spread) / scale,
        (place.height + 2 * spread) / scale
      )
    }
  }

  $effect(() => {
    void display
    ready = false // l'image de l'ancien écran ne sert plus
  })

  // Nouvel écran sous la fenêtre, ou flou qui demande une autre finesse : nouvelle capture
  // (l'ancienne image reste en attendant). Un déplacement ne change que la zone dessinée.
  $effect(() => {
    void display
    const { width: w, height: h } = untrack(() => place)
    const size = { width: Math.round(w / scale), height: Math.round(h / scale) }
    let alive = true
    let stream: MediaStream | null = null
    // Dessinée avec les animations de la page (lib/frames.ts), pas dans une image de plus.
    let cancel: (() => void) | undefined
    const paint = (): void => {
      cancel = undefined
      draw()
      ready = true
    }
    const next = (): void => {
      if (!alive) return
      cancel ??= nextFrame(paint, ready ? 1 : 0, LOOP_FPS)
      video.requestVideoFrameCallback(next)
    }
    navigator.mediaDevices
      .getDisplayMedia({ video: { frameRate: FPS, ...size }, audio: false })
      .then(async (s) => {
        stream = s
        if (!alive) return s.getTracks().forEach((t) => t.stop())
        video.srcObject = s
        video.requestVideoFrameCallback(next)
        await video.play()
      })
      .catch((error: unknown) => {
        if (alive) console.warn('[photon] flou réglable : capture refusée', error)
      })
    return () => {
      alive = false
      cancel?.()
      stream?.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    }
  })

  // Fenêtre déplacée, redimensionnée, flou changé : redessinée sans attendre l'écran suivant.
  $effect(draw)
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

<canvas bind:this={canvas} class:ready={ready && !place.moving} aria-hidden="true"></canvas>

<style>
  canvas {
    position: absolute;
    left: 0;
    top: 0;
    opacity: 0;
  }

  /* Fondu à l'apparition seulement : masquée d'un coup quand on glisse la fenêtre. */
  .ready {
    opacity: 1;
    transition: opacity var(--dur-fade) var(--ease-out);
  }
</style>
