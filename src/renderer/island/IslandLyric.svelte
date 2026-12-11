<script lang="ts">
  // Ligne de paroles en cours dans l'îlot : la nouvelle monte en fondu, l'ancienne s'efface vers
  // le haut (transform et opacity). Largeur fixe : la pilule ne change pas de taille à chaque ligne.
  import { fly } from 'svelte/transition'

  let {
    text,
    still = false,
    tint = false
  }: { text: string; still?: boolean; tint?: boolean } = $props()

  const SHIFT = 10 // px parcourus par une ligne qui entre ou sort
  const duration = $derived(still ? 0 : 420) // ms, comme --dur-swap (titre qui change)
</script>

<span class="lyric" class:tint aria-live="off">
  {#key text}
    <span
      class="line"
      in:fly={{ y: SHIFT, duration, opacity: 0 }}
      out:fly={{ y: -SHIFT, duration, opacity: 0 }}>{text}</span
    >
  {/key}
</span>

<style>
  /* Lignes empilées dans la même case pendant le fondu. */
  .lyric {
    display: grid;
    width: 296px;
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
  }

  .line {
    grid-area: 1 / 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--weight-semibold);
    color: var(--text);
  }

  /* Carte ouverte : ligne à la couleur de la pochette (lisible sur le verre, tint.test.ts). */
  .tint .line {
    color: var(--island-tint, var(--accent));
  }
</style>
