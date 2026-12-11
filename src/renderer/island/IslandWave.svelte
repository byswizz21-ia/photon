<script lang="ts">
  // Onde musicale : pendant la musique, le bord bas de la pilule ondule et bombe sur chaque coup
  // (niveaux envoyés par src/main/wave.ts, logique dans src/shared/wave.ts). Posé sous la pilule
  // (.pill, sa sœur dans .stage), il redessine son fond et son bord ; la pilule devient
  // transparente tant qu'il est actif. Au silence il s'efface : pilule d'origine, inchangée.
  // Exception assumée à « transform et opacity seulement » : un chemin redessiné par image, sur
  // des calques isolés sans mise en page, et seulement pendant la musique.
  import { onMount } from 'svelte'
  import {
    WAVE_POLL_MS,
    WAVE_REST,
    stepWave,
    wavePaths,
    type IslandWave,
    type WaveState
  } from '../../shared/wave'
  import { glass } from './glass' // --- glass ---

  let { notch }: { notch: boolean } = $props()

  const AMP_PX = 10 // creux pour un gonflement de 1 et une force de 1
  const MAX_AMP = 28
  const ROOM = 32 // px sous la pilule pour le creux (fenêtre de 260 px : large)
  const STALE_MS = 300 // plus de niveaux depuis : silence
  const MAX_QUEUE = 240
  const REST = 0.004
  const MIN_FRAME_MS = 15

  let root: HTMLDivElement
  let body: HTMLDivElement
  let svg: SVGSVGElement
  let tint: SVGPathElement
  let outline: SVGPathElement
  let glow: SVGPathElement
  let edge: SVGPathElement

  let queue: { at: number; level: number }[] = []
  let wave: WaveState = WAVE_REST
  let level = 0
  let strength = 1
  let lastMessage = -Infinity
  let frame = 0
  let previous = 0
  let pill: HTMLElement | null = null
  let size = { width: 0, height: 0, radius: 0 }
  const resize = new ResizeObserver(measure)

  onMount(() => {
    const stop = window.island.onWave(receive)
    return () => {
      stop()
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  })

  // Niveaux reçus : rejoués à leur cadence pendant le relevé suivant (léger retard, mais fluide).
  function receive(next: IslandWave | null): void {
    const now = performance.now()
    if (!next) {
      lastMessage = -Infinity
      return
    }
    lastMessage = now
    strength = next.strength
    // Aucun niveau (outil en train de redémarrer) : silence, pas d'onde figée.
    const levels = next.levels.length > 0 ? next.levels : [0]
    levels.forEach((v, i) => queue.push({ at: now + (i * WAVE_POLL_MS) / levels.length, level: v }))
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
    if (!frame) frame = requestAnimationFrame(draw)
  }

  // Pilule sœur, suivie par ResizeObserver (son contenu change sa largeur).
  function findPill(): HTMLElement | null {
    if (pill?.isConnected) return pill
    resize.disconnect()
    pill = root?.parentElement?.querySelector<HTMLElement>(':scope > .pill') ?? null
    if (pill) {
      resize.observe(pill)
      measure()
    }
    return pill
  }

  function measure(): void {
    if (!pill) return
    const { width, height } = pill.getBoundingClientRect()
    const radius = parseFloat(getComputedStyle(pill).borderBottomLeftRadius) || 0
    size = { width, height, radius }
    root.style.width = `${width}px`
    root.style.height = `${height + ROOM}px`
    svg.setAttribute('width', String(width))
    svg.setAttribute('height', String(height + ROOM))
  }

  function draw(time: number): void {
    // Écran à 144 Hz : 60 images par seconde suffisent (chaque image recompose la fenêtre).
    if (previous && time - previous < MIN_FRAME_MS) {
      frame = requestAnimationFrame(draw)
      return
    }
    const dt = previous ? (time - previous) / 1000 : 1 / 60
    previous = time
    const playing = time - lastMessage < STALE_MS
    let due = -1
    while (queue.length > 0 && queue[0]!.at <= time) due = Math.max(due, queue.shift()!.level)
    if (due >= 0) level = due
    if (!playing) {
      level = 0
      queue = []
    }
    wave = stepWave(wave, level, playing, dt)
    const target = findPill()
    if (!target || (!playing && wave.beat < REST)) {
      root?.classList.remove('on')
      wave = WAVE_REST
      frame = 0
      previous = 0
      return
    }
    paint()
    root.classList.add('on')
    frame = requestAnimationFrame(draw)
  }

  function paint(): void {
    const amp = Math.min(wave.beat * strength * AMP_PX, MAX_AMP)
    const box = { ...size, squareTop: notch, inset: 0 }
    const shape = wavePaths(box, amp, wave.phase)
    const line = wavePaths({ ...box, inset: 0.5 }, amp, wave.phase)
    const glowing = Math.min(wave.beat, 1)
    body.style.clipPath = `path('${shape.fill}')`
    tint.setAttribute('d', shape.fill)
    tint.style.opacity = String(0.5 * glowing)
    outline.setAttribute('d', line.outline)
    glow.setAttribute('d', line.edge)
    glow.style.opacity = String(0.3 * glowing)
    edge.setAttribute('d', line.edge)
    edge.style.opacity = String(glowing)
  }
</script>

<div class="wave" bind:this={root} aria-hidden="true">
  <div class="body glass-surface" use:glass bind:this={body}></div>
  <svg bind:this={svg}>
    <defs>
      <linearGradient id="island-wave-tint" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.35" class="clear" />
        <stop offset="1" class="color" />
      </linearGradient>
      <!-- Liseré : plein au centre, fondu vers les arrondis. -->
      <linearGradient id="island-wave-edge" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" class="clear" />
        <stop offset="0.3" class="solid" />
        <stop offset="0.7" class="solid" />
        <stop offset="1" class="clear" />
      </linearGradient>
    </defs>
    <path bind:this={tint} class="tint" />
    <path bind:this={outline} class="outline" />
    <path bind:this={glow} class="glow" />
    <path bind:this={edge} class="edge" />
  </svg>
</div>

<style>
  /* Calque sous la pilule, même place (centré en haut de .stage), invisible au repos. */
  .wave {
    position: absolute;
    top: 0;
    pointer-events: none;
    opacity: 0;
    transform-origin: top center;
    transition:
      transform var(--dur-spring) var(--ease-spring),
      opacity var(--dur-fade) var(--ease-out);
    --wave: var(--island-wave-color, var(--accent));
  }

  .wave:global(.on) {
    opacity: 1;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  /* Actif : la pilule ne garde que son contenu (et son reflet), le calque fait fond et bord. */
  :global(.stage:has(> .wave.on) > .pill) {
    background: transparent;
    border-color: transparent;
    box-shadow: none; /* sinon l'ombre et la lueur (teinte de la pochette) redessinent la pilule */
  }

  /* Carte ouverte : le calque part avec la pilule. */
  :global(.stage.open) > .wave {
    opacity: 0;
    transform: scale(1.12, 1.4);
  }

  .body,
  svg {
    position: absolute;
    inset: 0;
  }

  svg {
    overflow: visible;
  }

  /* --- glass --- Verre redessiné à chaque image : sans ombres (coupées par le chemin de toute façon). */
  .body {
    box-shadow: none;
  }

  path {
    fill: none;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .tint {
    fill: url(#island-wave-tint);
  }

  .clear {
    stop-color: var(--wave);
    stop-opacity: 0;
  }

  .color {
    stop-color: var(--wave);
    stop-opacity: 0.55;
  }

  .solid {
    stop-color: var(--wave);
  }

  .outline {
    stroke: var(--glass-edge);
    stroke-width: 1;
  }

  .glow {
    stroke: url(#island-wave-edge);
    stroke-width: 5;
  }

  .edge {
    stroke: url(#island-wave-edge);
    stroke-width: 1.5;
  }
</style>
