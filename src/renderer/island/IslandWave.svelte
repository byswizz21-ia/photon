<script lang="ts">
  // Onde musicale : pendant la musique, le bord libre de la pilule ondule et bombe sur chaque coup
  // (niveaux envoyés par src/main/wave.ts, logique dans src/shared/wave.ts). Posé juste avant la
  // pilule (.pill, sa sœur suivante), il la suit (place, taille, rayon) et redessine son fond et
  // son bord ; la pilule devient transparente tant qu'il est actif. Au silence il s'efface :
  // pilule d'origine, inchangée. Toute taille (pilule de 30 px, barre de 80 px large comme
  // l'écran) : amplitude proportionnelle à la hauteur, une bosse tous les ~420 px.
  // edge : bord de l'écran où la pilule est collée ; 'bottom' : l'onde bombe vers le haut.
  // Couleurs : dégradé de --island-palette-1..4 (palette de la pochette, music.svelte.ts).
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

  let { notch, edge = 'top' }: { notch: boolean; edge?: 'top' | 'bottom' } = $props()
  const id = $props.id() // dégradés propres à cette onde (plusieurs barres dans une page)

  const AMP = 1 / 3 // creux pour un gonflement de 1 et une force de 1, en hauteur de pilule
  const MAX_AMP = 0.93 // creux maximal, en hauteur de pilule
  const ROOM_EXTRA = 4 // px au-delà du creux maximal (trait et lueur)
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
  let stroke: SVGPathElement

  let queue: { at: number; level: number }[] = []
  let wave: WaveState = WAVE_REST
  let level = 0
  let strength = 1
  let lastMessage = -Infinity
  let frame = 0
  let previous = 0
  let pill: HTMLElement | null = null
  let size = { width: 0, height: 0, radius: 0, room: 0 }
  let at = { left: NaN, top: NaN }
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
    pill = root?.nextElementSibling?.matches('.pill')
      ? (root.nextElementSibling as HTMLElement)
      : null
    if (pill) {
      resize.observe(pill)
      measure()
    }
    return pill
  }

  // Taille et rayon du bord libre (bas si collée en haut, haut si collée en bas).
  function measure(): void {
    if (!pill) return
    const { offsetWidth: width, offsetHeight: height } = pill
    const style = getComputedStyle(pill)
    const corner = edge === 'bottom' ? style.borderTopLeftRadius : style.borderBottomLeftRadius
    const room = Math.ceil(MAX_AMP * height) + ROOM_EXTRA
    size = { width, height, radius: parseFloat(corner) || 0, room }
    root.style.width = `${width}px`
    root.style.height = `${height + room}px`
    svg.setAttribute('width', String(width))
    svg.setAttribute('height', String(height + room))
    at = { left: NaN, top: NaN }
  }

  // Même place que la pilule (l'espace du creux au-dessus si collée en bas). Lu à chaque image :
  // sans mise en page en attente, offsetLeft et offsetTop ne coûtent rien.
  function follow(target: HTMLElement): void {
    const left = target.offsetLeft
    const top = target.offsetTop - (edge === 'bottom' ? size.room : 0)
    if (left === at.left && top === at.top) return
    at = { left, top }
    root.style.left = `${left}px`
    root.style.top = `${top}px`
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
    follow(target)
    paint()
    root.classList.add('on')
    frame = requestAnimationFrame(draw)
  }

  function paint(): void {
    const amp = Math.min(wave.beat * strength * AMP, MAX_AMP) * size.height
    const box = { ...size, squareTop: notch, inset: 0, edge }
    const shape = wavePaths(box, amp, wave.phase)
    const line = wavePaths({ ...box, inset: 0.5 }, amp, wave.phase)
    const glowing = Math.min(wave.beat, 1)
    body.style.clipPath = `path('${shape.fill}')`
    tint.setAttribute('d', shape.fill)
    tint.style.opacity = String(0.5 * glowing)
    outline.setAttribute('d', line.outline)
    glow.setAttribute('d', line.edge)
    glow.style.opacity = String(0.3 * glowing)
    stroke.setAttribute('d', line.edge)
    stroke.style.opacity = String(glowing)
  }
</script>

<div class="wave" class:bottom={edge === 'bottom'} bind:this={root} aria-hidden="true">
  <div class="body glass-surface" use:glass bind:this={body}></div>
  <svg bind:this={svg}>
    <defs>
      <!-- Palette de la pochette de gauche à droite. -->
      <linearGradient id="{id}-colors" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" class="p1" />
        <stop offset="0.35" class="p2" />
        <stop offset="0.65" class="p3" />
        <stop offset="1" class="p4" />
      </linearGradient>
      <!-- Voile coloré : transparent côté écran, plein dans le creux. -->
      <linearGradient
        id="{id}-fade"
        x1="0"
        x2="0"
        y1={edge === 'bottom' ? 1 : 0}
        y2={edge === 'bottom' ? 0 : 1}
      >
        <stop offset="0.35" stop-color="white" stop-opacity="0" />
        <stop offset="1" stop-color="white" stop-opacity="0.6" />
      </linearGradient>
      <mask id="{id}-mask">
        <rect width="100%" height="100%" fill="url(#{id}-fade)" />
      </mask>
      <!-- Liseré : palette, fondu vers les arrondis. -->
      <linearGradient id="{id}-edge" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" class="p1 clear" />
        <stop offset="0.25" class="p1" />
        <stop offset="0.42" class="p2" />
        <stop offset="0.58" class="p3" />
        <stop offset="0.75" class="p4" />
        <stop offset="1" class="p4 clear" />
      </linearGradient>
    </defs>
    <path bind:this={tint} style:fill="url(#{id}-colors)" mask="url(#{id}-mask)" />
    <path bind:this={outline} class="outline" />
    <path bind:this={glow} class="glow" style:stroke="url(#{id}-edge)" />
    <path bind:this={stroke} class="edge" style:stroke="url(#{id}-edge)" />
  </svg>
</div>

<style>
  /* Calque sous la pilule, même place (recopiée par follow()), invisible au repos. */
  .wave {
    position: absolute;
    top: 0;
    pointer-events: none;
    opacity: 0;
    transform-origin: top center;
    transition:
      transform var(--dur-spring) var(--ease-spring),
      opacity var(--dur-fade) var(--ease-out);
  }

  .wave.bottom {
    transform-origin: bottom center;
  }

  .wave:global(.on) {
    opacity: 1;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  /* Actif : la pilule ne garde que son contenu (et son reflet), le calque fait fond et bord. */
  :global(.wave.on + .pill) {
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

  .p1 {
    stop-color: var(--island-palette-1, var(--island-wave-color, var(--accent)));
  }

  .p2 {
    stop-color: var(--island-palette-2, var(--island-wave-color, var(--accent)));
  }

  .p3 {
    stop-color: var(--island-palette-3, var(--island-wave-color, var(--accent)));
  }

  .p4 {
    stop-color: var(--island-palette-4, var(--island-wave-color, var(--accent)));
  }

  .clear {
    stop-opacity: 0;
  }

  .outline {
    stroke: var(--glass-edge);
    stroke-width: 1;
  }

  .glow {
    stroke-width: 6;
  }

  .edge {
    stroke-width: 2;
  }
</style>
