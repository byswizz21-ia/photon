<script lang="ts">
  // Fond « aurora » de la pilule pendant la lecture : taches floues aux couleurs de la pochette
  // (palette.ts) qui se fondent et dérivent lentement, sous le texte. Taches = dégradés radiaux
  // peints une fois, puis seulement déplacées et agrandies (transform) : rien n'est repeint.
  // Deux calques se relaient : la palette du morceau suivant arrive dans le calque caché, puis
  // fondu croisé (opacity). Effacé et arrêté en pause ; immobile sous « réduire les animations ».
  // À poser en premier enfant de la pilule (.pill), qui le découpe à sa forme.
  import { untrack } from 'svelte'

  let { colors, still }: { colors: string[] | null; still: boolean } = $props()

  let layers = $state<(string[] | null)[]>([null, null])
  let front = $state(0)

  $effect(() => {
    const next = colors
    untrack(() => {
      if (!next || next.join() === layers[front]?.join()) return
      const back = 1 - front
      layers[back] = next
      front = back
    })
  })
</script>

<span class="aurora" class:on={colors !== null} class:still aria-hidden="true">
  {#each layers as layer, i (i)}
    {#if layer}
      <span class="layer" class:front={i === front}>
        {#each layer as color, j (j)}<span class="blob" style:--blob={color}></span>{/each}
      </span>
    {/if}
  {/each}
</span>

<style>
  /* La pilule devient un contexte d'empilement : le fond passe sous son contenu, sur son verre. */
  :global(.pill:has(> .aurora)) {
    isolation: isolate;
  }

  .aurora,
  .layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .aurora {
    z-index: -1;
    opacity: 0;
    transition: opacity var(--dur-tint) var(--ease-out);
  }

  .aurora.on {
    opacity: 1;
  }

  .layer {
    opacity: 0;
    transition: opacity var(--dur-tint) var(--ease-out);
  }

  .layer.front {
    opacity: 1;
  }

  /* 4 taches réparties sur la largeur, plus hautes que la pilule : leurs bords flous débordent. */
  .blob {
    position: absolute;
    top: -80%;
    width: 52%;
    height: 260%;
    background: radial-gradient(
      closest-side,
      var(--blob),
      color-mix(in srgb, var(--blob) 55%, transparent) 55%,
      transparent
    );
    will-change: transform;
    animation: drift var(--dur-aurora) var(--ease-glide) infinite alternate;
  }

  .blob:nth-child(1) {
    left: -14%;
  }

  .blob:nth-child(2) {
    left: 14%;
    animation-duration: calc(var(--dur-aurora) * 1.27);
    animation-delay: calc(var(--dur-aurora) * -0.6);
    animation-direction: alternate-reverse;
  }

  .blob:nth-child(3) {
    left: 40%;
    animation-duration: calc(var(--dur-aurora) * 0.83);
    animation-delay: calc(var(--dur-aurora) * -0.3);
  }

  .blob:nth-child(4) {
    left: 64%;
    animation-duration: calc(var(--dur-aurora) * 1.41);
    animation-delay: calc(var(--dur-aurora) * -0.9);
    animation-direction: alternate-reverse;
  }

  .aurora:not(.on) .blob {
    animation-play-state: paused;
  }

  .still .blob {
    animation: none;
  }

  @keyframes drift {
    from {
      transform: translate(-18%, -12%) scale(1);
    }
    50% {
      transform: translate(10%, 14%) scale(1.25, 0.9);
    }
    to {
      transform: translate(22%, -6%) scale(0.9, 1.15);
    }
  }
</style>
