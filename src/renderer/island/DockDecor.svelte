<script lang="ts">
  // Décor de l'îlot du dock Horizon pendant la musique (design « Dock Photon ») : barres
  // d'égaliseur en bas, aux couleurs de la pochette. Purement décoratif. Obsidienne a son
  // visualiseur (DockViz.svelte). Figé avec « Réduire les animations ».
  let { still }: { still: boolean } = $props()

  const BARS = 32
  // Hauteur et décalage de chaque barre, fixes : un motif irrégulier sans hasard à chaque rendu.
  const bars = Array.from({ length: BARS }, (_, n) => ({
    height: 30 + ((n * 37) % 70), // % de la hauteur de l'égaliseur
    delay: -((n * 173) % 900) // ms
  }))
</script>

<span class="decor" class:still aria-hidden="true">
  <span class="deq">
    {#each bars as bar, n (n)}
      <span style:height="{bar.height}%" style:animation-delay="{bar.delay}ms"></span>
    {/each}
  </span>
</span>

<style>
  .decor {
    position: absolute;
    inset: 0;
    z-index: -1; /* sous le texte, sur le fond (même rang que l'aurora) */
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }

  .deq {
    position: absolute;
    display: flex;
    left: 10px;
    right: 10px;
    bottom: 1px;
    height: 16px;
    align-items: flex-end;
    justify-content: space-between;
    mask: linear-gradient(90deg, transparent, #000 30% 70%, transparent);
  }

  .deq span {
    width: 2px;
    border-radius: 2px 2px 0 0;
    background: linear-gradient(
      0deg,
      var(--dock-art-1),
      color-mix(in srgb, var(--text) 55%, transparent)
    );
    transform-origin: 50% 100%;
    animation: eq var(--dur-eq) ease-in-out infinite alternate;
  }

  .still .deq span {
    animation: none;
  }

  @keyframes eq {
    from {
      transform: scaleY(0.25);
    }
    to {
      transform: scaleY(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .deq span {
      animation: none;
    }
  }
</style>
