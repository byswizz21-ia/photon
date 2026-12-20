<script lang="ts">
  // Onde de choc du drop (V5) : un cercle d'accent part du compagnon et traverse l'écran en
  // s'effaçant, pendant que les bords de l'écran s'illuminent un instant. Web Animations,
  // transform et opacity seulement ; se retire seule (onend).
  let {
    x,
    y,
    from,
    onend
  }: {
    x: number // centre du corps, en coordonnées du calque
    y: number
    from: number // diamètre de départ du cercle (px), celui du corps
    onend: () => void
  } = $props()

  let ring: HTMLDivElement
  let edge: HTMLDivElement

  // Rayon final : la diagonale de l'écran, l'onde en sort d'où qu'elle parte.
  const reach = Math.hypot(window.innerWidth, window.innerHeight)

  // Durées et courbe lues dans les tokens (« 860ms » ou « 1.2s »).
  function token(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  }
  function ms(name: string): number {
    const value = token(name)
    const n = parseFloat(value)
    if (!Number.isFinite(n)) return 0
    return value.endsWith('ms') ? n : n * 1000
  }

  $effect(() => {
    const easing = token('--ease-out').replace(/\s+/g, ' ') || 'linear'
    const start = Math.min(1, Math.max(0.01, from / (2 * reach)))
    const wave = ring.animate(
      [
        { transform: `scale(${start})`, opacity: 1 },
        { transform: 'scale(1)', opacity: 0 }
      ],
      { duration: ms('--dur-beat'), easing, fill: 'both' }
    )
    const flash = edge.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.25 }, { opacity: 0 }], {
      duration: ms('--dur-eq'),
      easing,
      fill: 'both'
    })
    // Annulée (calque arrêté) : la promesse est rejetée, rien à faire.
    Promise.all([wave.finished, flash.finished]).then(onend, () => {})
    return () => {
      wave.cancel()
      flash.cancel()
    }
  })
</script>

<div class="edge" bind:this={edge}></div>
<div
  class="ring"
  bind:this={ring}
  style:left="{x - reach}px"
  style:top="{y - reach}px"
  style:width="{2 * reach}px"
  style:height="{2 * reach}px"
></div>

<style>
  .edge,
  .ring {
    position: absolute;
    pointer-events: none;
    opacity: 0;
  }

  .edge {
    inset: 0;
    will-change: opacity;
    box-shadow:
      inset 0 0 0 1px var(--border-accent-soft),
      inset 0 0 120px -30px color-mix(in srgb, var(--accent) 80%, transparent);
  }

  .ring {
    will-change: opacity, transform;
    border: 2px solid var(--accent);
    border-radius: 50%; /* cercle : --radius-pill (999px) ne suffit pas à cette taille */
    box-shadow:
      var(--glow-card),
      inset 0 0 40px -12px var(--accent);
  }
</style>
