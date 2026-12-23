<script lang="ts">
  // Visualiseur « champ de photons » de l'îlot dans le dock Obsidienne (design « Dock Photon 2 ») :
  // 49 barres (tête lumineuse et traînée) montées par le son, 5 lueurs « aurore » dessous. Niveaux
  // réels de src/main/wave.ts (ceux de l'onde de l'îlot), faux signal si l'onde est décochée ;
  // forme des bandes : spectrum (src/shared/wave.ts). Pose aussi le halo de la pochette du lecteur
  // (.halo, lib/music/BarMusic.svelte). Figé avec « Réduire les animations ». words : paroles
  // devant (Island.svelte), visualiseur estompé.
  // Un seul petit canvas (exception de l'onde, IslandWave.svelte) : barres et lueurs peintes une fois
  // en planches, puis seulement recopiées. Un élément par barre redessinait tout le verre du dock.
  import { onMount } from 'svelte'
  import { nextFrame } from '../lib/frames'
  import {
    WAVE_POLL_MS,
    WAVE_REST,
    fakeLevel,
    spectrum,
    stepWave,
    type IslandWave,
    type WaveState
  } from '../../shared/wave'

  let { still, playing, words }: { still: boolean; playing: boolean; words: boolean } = $props()

  const BARS = 49
  const MID = (BARS - 1) / 2
  const REST = 0.07 // hauteur au repos : la tête seule dépasse
  const AURORA = [5, 14, 24, 34, 43] // barre qui gonfle chaque lueur
  const STALE_MS = 300 // plus de niveaux depuis : onde coupée, faux signal
  const MAX_QUEUE = 240
  const FPS = 30 // les niveaux arrivent 20 fois par seconde : 60 n'apporte rien
  const UP = 26 // montée rapide d'une barre
  const DOWN = 7.5 // descente douce
  const FADE = 14 // fondu quand les paroles passent devant (~200 ms)
  const BEHIND = { bars: 0.13, glows: 0.6 } // opacité derrière les paroles

  const BAR = 3 // px, largeur d'une barre
  const PAD = 10 // px autour d'une barre dans la planche : lueur de sa tête
  const CELL = BAR + 2 * PAD
  const EDGE = 11 // px libres à gauche et à droite du champ
  const TOP = 4 // px libres en haut : tête d'une barre à fond
  const GLOW = { width: 150, height: 92, alpha: 0.62 } // une lueur, px

  // Couleur de chaque barre : --dock-hi-1 au centre, puis -2, -3 et -4 vers les bords.
  const barColor = (hi: string[], k: number): string => {
    const d = (Math.abs(k - MID) / MID) * 3
    const step = Math.min(Math.floor(d), 2)
    return `color-mix(in srgb, ${hi[step + 1]} ${Math.round((d - step) * 100)}%, ${hi[step]})`
  }
  const distance = (k: number): number => Math.abs(k - MID) / MID

  let field: HTMLElement
  let canvas: HTMLCanvasElement
  let box = { width: 0, height: 0, ratio: 1 }
  let sheets: { bars: OffscreenCanvas; glows: OffscreenCanvas[] } | null = null
  const levels = new Array<number>(BARS).fill(REST)
  let queue: { at: number; level: number }[] = []
  let wave: WaveState = WAVE_REST
  let level = 0
  let fade = 0 // 0 : visualiseur seul, 1 : paroles devant
  let lastMessage = -Infinity
  let cancel: (() => void) | null = null
  let previous = 0
  let halos: HTMLElement[] = []

  onMount(() => {
    const stop = window.island.onWave(receive)
    // Taille (hauteur du dock, écran d'une autre échelle) ou couleurs changées : planches refaites.
    const resized = new ResizeObserver(resize)
    resized.observe(field, { box: 'device-pixel-content-box' })
    const recolored = new MutationObserver(redraw)
    recolored.observe(document.documentElement, { attributeFilter: ['style', 'data-backdrop'] })
    return () => {
      stop()
      resized.disconnect()
      recolored.disconnect()
      cancel?.()
      for (const halo of halos) halo.style.cssText = ''
    }
  })

  // Lecture, pause ou réglage changés : la boucle repart (elle s'arrête d'elle-même au repos).
  $effect(() => {
    void playing
    if (still) {
      fade = words ? 1 : 0
      paint(stillLevels())
    } else wake()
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
    if (!still) cancel ??= nextFrame(draw, previous, FPS)
  }

  // Figé : un spectre posé, sans mouvement.
  function stillLevels(): number[] {
    const pose = { avg: 0.5, beat: 0.9, phase: 0 }
    return levels.map((_, k) => (playing ? spectrum(distance(k), 0, pose) : REST))
  }

  function draw(time: number): void {
    cancel = null
    const dt = previous ? Math.min((time - previous) / 1000, 0.05) : 1 / 60
    previous = time
    let due = -1
    while (queue.length > 0 && queue[0]!.at <= time) due = Math.max(due, queue.shift()!.level)
    if (due >= 0) level = due
    const s = time / 1000
    // Onde décochée dans les réglages : aucun niveau, le faux signal fait vivre le champ.
    const now = time - lastMessage < STALE_MS ? level : fakeLevel(s)
    wave = stepWave(wave, playing ? now : 0, playing, dt)
    fade += ((words ? 1 : 0) - fade) * (1 - Math.exp(-dt * FADE))
    let busy = playing
    for (let k = 0; k < BARS; k++) {
      const side = 1 + 0.1 * Math.sin(k * 2.3 + s * 3)
      const to = playing ? Math.min(spectrum(distance(k), s, wave) * side, 0.97) : REST
      const from = levels[k]!
      levels[k] = from + (to - from) * (1 - Math.exp(-dt * (to > from ? UP : DOWN)))
      if (Math.abs(to - levels[k]!) > 0.003) busy = true
    }
    paint(levels)
    if (busy) cancel = nextFrame(draw, time, FPS)
    else previous = 0
  }

  function resize(): void {
    box = { width: field.clientWidth, height: field.clientHeight, ratio: devicePixelRatio }
    canvas.width = Math.round(box.width * box.ratio)
    canvas.height = Math.round(box.height * box.ratio)
    redraw()
  }

  function redraw(): void {
    sheets = null
    if (still) paint(stillLevels())
    else wake()
  }

  // Planche vide, à l'échelle de l'écran : on y dessine en px de la page.
  function sheet(
    width: number,
    height: number
  ): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
    const size = [width, height].map((side) => Math.ceil(side * box.ratio)) as [number, number]
    const plate = new OffscreenCanvas(...size)
    const context = plate.getContext('2d')!
    context.scale(box.ratio, box.ratio)
    return [plate, context]
  }

  // Les 49 barres (traînée, tête, lueur) côte à côte, et une lueur par couleur d'aurore.
  function drawSheets(): NonNullable<typeof sheets> {
    const css = (name: string): string => {
      canvas.style.color = `var(${name})` // couleur résolue (color-mix, palette de la pochette)
      return getComputedStyle(canvas).color
    }
    const hi = [1, 2, 3, 4].map((n) => css(`--dock-hi-${n}`))
    const white = css('--dock-hi-white')
    canvas.style.color = ''

    const height = box.height - TOP
    const [bars, b] = sheet(CELL * BARS, height + PAD)
    for (let k = 0; k < BARS; k++) {
      b.fillStyle = barColor(hi, k)
      b.beginPath()
      b.roundRect(k * CELL + PAD, PAD, BAR, height, BAR / 2)
      b.fill()
    }
    const trail = b.createLinearGradient(0, PAD, 0, PAD + height)
    trail.addColorStop(2 / height, '#000')
    trail.addColorStop(0.36, 'rgb(0 0 0 / 0.58)')
    trail.addColorStop(0.88, 'rgb(0 0 0 / 0.1)')
    b.globalCompositeOperation = 'destination-in'
    b.fillStyle = trail
    b.fillRect(0, 0, CELL * BARS, height + PAD)
    b.globalCompositeOperation = 'source-over'
    const dot = (k: number, radius: number, shift = 0): void => {
      b.beginPath()
      b.arc(k * CELL + PAD + BAR / 2 - shift, PAD + BAR / 2, radius, 0, 2 * Math.PI)
      b.fill()
    }
    const away = CELL * BARS * 2 // la lueur seule : le rond qui la porte est dessiné hors planche
    for (let k = 0; k < BARS; k++) {
      const color = barColor(hi, k)
      b.fillStyle = b.shadowColor = color
      b.shadowBlur = 7 * box.ratio
      b.shadowOffsetX = away * box.ratio
      dot(k, BAR / 2 + 1, away)
      b.shadowColor = 'transparent'
      b.fillStyle = `color-mix(in srgb, ${color} 22%, ${white})`
      dot(k, BAR / 2)
    }

    // Couleur pleine puis découpe : un dégradé de canvas vers « transparent » tirerait au noir.
    const glows = [hi[3]!, hi[2]!, hi[1]!].map((color) => {
      const [glow, g] = sheet(GLOW.width, GLOW.height)
      const fade = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      fade.addColorStop(0, '#000')
      fade.addColorStop(1, 'transparent')
      g.translate(GLOW.width / 2, GLOW.height / 2)
      g.scale(GLOW.width / 2, GLOW.height / 2)
      g.fillStyle = color
      g.fillRect(-1, -1, 2, 2)
      g.globalCompositeOperation = 'destination-in'
      g.fillStyle = fade
      g.fillRect(-1, -1, 2, 2)
      return glow
    })
    return { bars, glows }
  }

  // Barres, lueurs et halo de la pochette.
  function paint(next: number[]): void {
    const c = canvas?.getContext('2d')
    if (!c || box.width === 0 || box.height <= TOP) return
    const { bars, glows } = (sheets ??= drawSheets())
    const { width, height, ratio } = box
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.clearRect(0, 0, width, height)
    c.globalAlpha = GLOW.alpha * (1 - fade * (1 - BEHIND.glows))
    AURORA.forEach((k, n) => {
      const level = (next[k - 1]! + next[k]! + next[k + 1]!) / 3
      const tall = GLOW.height * (0.25 + 1.15 * level)
      const x = ((8 + n * 21) / 100) * width - GLOW.width / 2
      c.drawImage(glows[Math.min(n, 4 - n)]!, x, height - tall / 2, GLOW.width, tall)
    })
    const gap = (width - 2 * EDGE - BAR) / (BARS - 1)
    const tall = height - TOP + PAD
    c.globalAlpha = 1 - fade * (1 - BEHIND.bars)
    next.forEach((level, k) => {
      const x = Math.round((EDGE + k * gap) * ratio) / ratio
      const y = TOP + (1 - level) * (height - 2 * TOP)
      const from = k * CELL * ratio
      c.drawImage(bars, from, 0, CELL * ratio, tall * ratio, x - PAD, y - PAD, CELL, tall)
    })
    if (!halos.every((h) => h.isConnected) || halos.length === 0)
      halos = [...document.querySelectorAll<HTMLElement>('.halo-clip > .halo')]
    const center = next[MID]!
    for (const halo of halos) {
      halo.style.transform = `scale(${(0.82 + 0.34 * center).toFixed(3)})`
      halo.style.opacity = (0.02 + 0.72 * center).toFixed(3)
    }
  }
</script>

<span class="field" bind:this={field} aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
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

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
