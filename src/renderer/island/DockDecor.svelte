<script lang="ts">
  // Décor de l'îlot dans le dock pendant la musique (design « Dock Photon ») : vagues qui glissent
  // en bas (Obsidienne) ou barres d'égaliseur (Horizon), aux couleurs de la pochette. Purement
  // décoratif ; le look choisit ce qui se voit (dock.css). Figé avec « Réduire les animations ».
  let { still }: { still: boolean } = $props()

  const BARS = 32
  // Hauteur et décalage de chaque barre, fixes : un motif irrégulier sans hasard à chaque rendu.
  const bars = Array.from({ length: BARS }, (_, n) => ({
    height: 30 + ((n * 37) % 70), // % de la hauteur de l'égaliseur
    delay: -((n * 173) % 900) // ms
  }))
  // Vague répétée deux fois sur 200 % de large : la glisser de -50 % boucle sans à-coup.
  const WAVE = 'M0 8 Q 50 0 100 8 T 200 8 T 300 8 T 400 8 V 20 H 0 Z'
</script>

<span class="decor" class:still aria-hidden="true">
  <svg class="dw" viewBox="0 0 400 20" preserveAspectRatio="none"><path d={WAVE} /></svg>
  <svg class="dw w2" viewBox="0 0 400 20" preserveAspectRatio="none"><path d={WAVE} /></svg>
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

  .dw,
  .deq {
    display: none;
  }

  .dw {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 200%;
    height: 12px;
    fill: color-mix(in srgb, var(--dock-art-1) 55%, transparent);
    animation: slide var(--dur-wave) linear infinite;
  }

  .dw.w2 {
    height: 9px;
    fill: color-mix(in srgb, var(--dock-art-2) 70%, transparent);
    animation-duration: calc(var(--dur-wave) * 1.7);
    animation-direction: reverse;
  }

  .deq {
    position: absolute;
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

  /* Le look choisit son décor. */
  :global([data-look='obsidian']) .dw {
    display: block;
  }

  :global([data-look='horizon']) .deq {
    display: flex;
  }

  .still .dw,
  .still .deq span {
    animation: none;
  }

  @keyframes slide {
    to {
      transform: translateX(-50%);
    }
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
    .dw,
    .deq span {
      animation: none;
    }
  }
</style>
