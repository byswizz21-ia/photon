<script lang="ts">
  // Un chiffre : une bande 0→9 qui glisse vers la valeur avec un ressort (transform seulement).
  // La position est cumulée et prend le plus court chemin : 9 → 0 avance d'un cran au lieu de
  // redescendre toute la bande. Le « 0 » répété en bas rend le passage 9 → 0 continu.
  // Même ressort que Spring de Svelte, mais à 60 images par seconde : à 240 Hz, la seconde d'une
  // horloge redessinait la fenêtre 90 fois par seconde.
  import { untrack } from 'svelte'
  import { reducedMotion } from '../state.svelte'
  import { nextFrame } from './frames'

  let { value }: { value: number } = $props()

  const FPS = 60
  const STIFFNESS = 0.12
  const DAMPING = 0.62
  const PRECISION = 0.01

  let target = untrack(() => value)
  let position = $state(target)
  let speed = 0 // par 60e de seconde
  let last = 0
  let cancel: (() => void) | undefined

  function step(time: number): void {
    const dt = last ? Math.min(time - last, 1000 / 30) * 0.06 : 1
    last = time
    speed += STIFFNESS * (target - position) - DAMPING * speed
    position += speed * dt
    if (Math.abs(speed * dt) < PRECISION && Math.abs(target - position) < PRECISION) stop()
    else cancel = nextFrame(step, last, FPS)
  }

  function stop(): void {
    cancel?.()
    cancel = undefined
    position = target
    speed = last = 0
  }

  $effect(() => {
    target += ((((value - target) % 10) + 15) % 10) - 5 // écart le plus court, de -5 à +4
    const still = reducedMotion()
    untrack(() => {
      if (still) stop()
      else if (target !== position) cancel ??= nextFrame(step, 0, FPS)
    })
  })
  $effect(() => () => cancel?.())

  const offset = $derived(((position % 10) + 10) % 10)
</script>

<span class="digit">
  <span class="strip" style:transform="translateY({-offset}em)">
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as n, i (i)}
      <span>{n}</span>
    {/each}
  </span>
</span>

<style>
  .digit {
    display: inline-block;
    height: 1em;
    overflow: hidden;
    line-height: 1;
  }

  .strip {
    display: flex;
    flex-direction: column;
    will-change: transform;
  }

  .strip span {
    height: 1em;
  }
</style>
