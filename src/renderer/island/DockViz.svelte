<script lang="ts">
  // Visualiseur « champ de photons » de l'îlot dans le dock Obsidienne (design « Dock Photon 2 ») :
  // 49 barres (tête lumineuse et traînée) montées par le son, 5 lueurs « aurore » dessous. Niveaux
  // réels de src/main/wave.ts (ceux de l'onde de l'îlot), faux signal si l'onde est décochée ;
  // forme des bandes : spectrum (src/shared/wave.ts). Pose aussi le halo de la pochette du lecteur
  // (.halo, lib/music/BarMusic.svelte). Figé avec « Réduire les animations ». Classe .words sur la
  // scène (Island.svelte) : paroles devant, visualiseur estompé (dock.css).
  import { onMount } from 'svelte'
  import {
    WAVE_POLL_MS,
    WAVE_REST,
    fakeLevel,
    spectrum,
    stepWave,
    type IslandWave,
    type WaveState
  } from '../../shared/wave'

  let { still, playing }: { still: boolean; playing: boolean } = $props()

  const BARS = 49
  const MID = (BARS - 1) / 2
  const REST = 0.07 // hauteur au repos : la tête seule dépasse
  const AURORA = [5, 14, 24, 34, 43] // barre qui gonfle chaque lueur
  const STALE_MS = 300 // plus de niveaux depuis : onde coupée, faux signal
  const MAX_QUEUE = 240
  const MIN_FRAME_MS = 15 // 60 images par seconde au plus
  const UP = 26 // montée rapide d'une barre
  const DOWN = 7.5 // descente douce

  // Couleur de chaque barre : --dock-hi-1 au centre, puis -2, -3 et -4 vers les bords.
  const colors = Array.from({ length: BARS }, (_, k) => {
    const d = (Math.abs(k - MID) / MID) * 3
    const step = Math.min(Math.floor(d), 2)
    const mix = Math.round((d - step) * 100)
    return `color-mix(in srgb, var(--dock-hi-${step + 2}) ${mix}%, var(--dock-hi-${step + 1}))`
  })
  const distance = (k: number): number => Math.abs(k - MID) / MID

  let field: HTMLElement
  const levels = new Array<number>(BARS).fill(REST)
  let queue: { at: number; level: number }[] = []
  let wave: WaveState = WAVE_REST
  let level = 0
  let lastMessage = -Infinity
  let frame = 0
  let previous = 0
  let travel = 0
  let halos: HTMLElement[] = []

  onMount(() => {
    const stop = window.island.onWave(receive)
    return () => {
      stop()
      cancelAnimationFrame(frame)
      for (const halo of halos) halo.style.cssText = ''
    }
  })

  // Lecture, pause ou réglage changés : la boucle repart (elle s'arrête d'elle-même au repos).
  $effect(() => {
    void playing
    if (still) paint(stillLevels())
    else wake()
  })

  // Niveaux reçus : rejoués à leur cadence pendant le relevé suivant (comme IslandWave.svelte).
  function receive(next: IslandWave | null): void {
    if (!next) return
    const now = performance.now()
    lastMessage = now
    const list = next.levels.length > 0 ? next.levels : [0]
    list.forEach((v, i) => queue.push({ at: now + (i * WAVE_POLL_MS) / list.length, level: v }))
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
    wake()
  }

  function wake(): void {
    if (!frame && !still) frame = requestAnimationFrame(draw)
  }

  // Figé : un spectre posé, sans mouvement.
  function stillLevels(): number[] {
    const pose = { avg: 0.5, beat: 0.9, phase: 0 }
    return levels.map((_, k) => (playing ? spectrum(distance(k), 0, pose) : REST))
  }

  function draw(time: number): void {
    frame = 0
    if (previous && time - previous < MIN_FRAME_MS) {
      frame = requestAnimationFrame(draw)
      return
    }
    const dt = previous ? Math.min((time - previous) / 1000, 0.05) : 1 / 60
    previous = time
    let due = -1
    while (queue.length > 0 && queue[0]!.at <= time) due = Math.max(due, queue.shift()!.level)
    if (due >= 0) level = due
    const s = time / 1000
    // Onde décochée dans les réglages : aucun niveau, le faux signal fait vivre le champ.
    const now = time - lastMessage < STALE_MS ? level : fakeLevel(s)
    wave = stepWave(wave, playing ? now : 0, playing, dt)
    let busy = playing
    for (let k = 0; k < BARS; k++) {
      const side = 1 + 0.1 * Math.sin(k * 2.3 + s * 3)
      const to = playing ? Math.min(spectrum(distance(k), s, wave) * side, 0.97) : REST
      const from = levels[k]!
      levels[k] = from + (to - from) * (1 - Math.exp(-dt * (to > from ? UP : DOWN)))
      if (Math.abs(to - levels[k]!) > 0.003) busy = true
    }
    paint(levels)
    if (busy) frame = requestAnimationFrame(draw)
    else previous = 0
  }

  // Barres, lueurs et halo de la pochette : transform et opacity seulement.
  function paint(next: number[]): void {
    if (!field) return
    if (!travel) travel = Math.max(field.clientHeight - 8, 0)
    const [aur, viz] = field.children as unknown as [HTMLElement, HTMLElement]
    next.forEach((v, k) => {
      const bar = viz.children[k] as HTMLElement | undefined
      if (bar) bar.style.transform = `translateY(${((1 - v) * travel).toFixed(2)}px)`
    })
    AURORA.forEach((k, n) => {
      const glow = aur.children[n] as HTMLElement | undefined
      const v = (next[k - 1]! + next[k]! + next[k + 1]!) / 3
      if (glow) glow.style.transform = `scaleY(${(0.25 + 1.15 * v).toFixed(3)})`
    })
    if (!halos.every((h) => h.isConnected) || halos.length === 0)
      halos = [...document.querySelectorAll<HTMLElement>('.halo')]
    const center = next[MID]!
    for (const halo of halos) {
      halo.style.transform = `scale(${(0.82 + 0.34 * center).toFixed(3)})`
      halo.style.opacity = (0.02 + 0.72 * center).toFixed(3)
    }
  }
</script>

<span class="field" bind:this={field} aria-hidden="true">
  <span class="aur">
    {#each AURORA as k, n (k)}<span style:left="{8 + n * 21}%" data-n={n}></span>{/each}
  </span>
  <span class="viz">
    {#each colors as color, k (k)}<span style:--c={color}></span>{/each}
  </span>
</span>

<style>
  .field {
    position: absolute;
    inset: 0;
    z-index: -1; /* sous le texte (paroles), sur le fond de l'îlot */
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }

  .aur,
  .viz {
    position: absolute;
    inset: 0;
    transition: opacity var(--dur-hover) var(--ease-out);
  }

  .aur span {
    position: absolute;
    bottom: -46px;
    width: 150px;
    height: 92px;
    margin-left: -75px;
    border-radius: 50%;
    opacity: 0.62;
    background: radial-gradient(closest-side, var(--dock-hi-4), transparent);
    transform: scaleY(0.33);
  }

  .aur span[data-n='1'],
  .aur span[data-n='3'] {
    background: radial-gradient(closest-side, var(--dock-hi-3), transparent);
  }

  .aur span[data-n='2'] {
    background: radial-gradient(closest-side, var(--dock-hi-2), transparent);
  }

  .viz {
    display: flex;
    justify-content: space-between;
    padding: 0 11px;
  }

  .viz span {
    position: relative;
    width: 3px;
    height: calc(100% - 4px);
    margin-top: 4px;
    border-radius: 3px;
    background: linear-gradient(
      180deg,
      var(--c) 2px,
      color-mix(in srgb, var(--c) 58%, transparent) 36%,
      color-mix(in srgb, var(--c) 10%, transparent) 88%
    );
    transform: translateY(100%);
  }

  /* Tête lumineuse. */
  .viz span::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--c) 22%, var(--dock-hi-white));
    box-shadow: 0 0 7px 1px var(--c);
  }

  :global(.words) .viz {
    opacity: 0.13;
  }

  :global(.words) .aur {
    opacity: 0.6;
  }
</style>
