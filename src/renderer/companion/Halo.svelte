<script lang="ts">
  // Halo du geste « montrer » (SPEC › Actions) : contour lumineux autour d'une zone de l'écran,
  // couleur d'accent, le temps du geste puis fondu de sortie. Opacité et transform seulement.
  import type { Bounds } from '../../shared/model'

  let {
    box,
    life,
    still,
    onend
  }: {
    box: Bounds // en coordonnées du calque (haloBox)
    life: number // ms avant la sortie
    still: boolean // mouvement réduit : disparaît d'un coup
    onend: () => void
  } = $props()

  let leaving = $state(false)

  $effect(() => {
    const timer = setTimeout(() => {
      if (still) onend()
      else leaving = true
    }, life)
    return () => clearTimeout(timer)
  })
</script>

<div
  class="halo"
  class:leaving
  style:left="{box.x}px"
  style:top="{box.y}px"
  style:width="{box.width}px"
  style:height="{box.height}px"
  onanimationend={(event) => leaving && event.target === event.currentTarget && onend()}
>
  <div class="ring"></div>
</div>

<style>
  .halo {
    position: absolute;
    pointer-events: none;
    will-change: opacity, transform;
    animation: enter var(--dur-spring-card) var(--ease-spring) both;
  }

  .halo.leaving {
    animation: leave var(--dur-fade) var(--ease-out) both;
  }

  .ring {
    position: absolute;
    inset: 0;
    border: 2px solid var(--accent);
    border-radius: var(--radius-window);
    box-shadow: var(--glow-card);
    will-change: opacity;
    animation: pulse var(--dur-pulse) var(--ease-out) infinite alternate;
  }

  :global([data-reduce-motion]) .ring {
    animation: none;
  }

  @keyframes enter {
    from {
      opacity: 0;
      transform: scale(1.03);
    }
  }

  @keyframes leave {
    to {
      opacity: 0;
    }
  }

  @keyframes pulse {
    to {
      opacity: 0.55;
    }
  }
</style>
