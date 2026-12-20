<script lang="ts">
  // Contenu d'une capsule de la barre (src/renderer/island/Bar.svelte) : une ligne centrée,
  // même rythme pour tous les widgets compacts. Classes utiles : .muted, .tag, .num, .btn (bouton rond), .wide (caché si
  // la capsule est étroite).
  import type { Snippet } from 'svelte'

  let { children, title }: { children: Snippet; title?: string } = $props()
</script>

<div class="line" {title}>{@render children()}</div>

<style>
  .line {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: safe center; /* trop étroite : coupée à droite, jamais à gauche */
    gap: 8px;
    padding: 0 14px;
    overflow: hidden;
    white-space: nowrap;
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
  }

  .line :global(svg) {
    flex: none;
    color: var(--accent);
  }

  .line :global(.muted) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  /* Étiquette courte qui ne se serre jamais (« CPU »). */
  .line :global(.tag) {
    flex: none;
    color: var(--text-muted);
  }

  .line :global(.num) {
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }

  .line :global(button) {
    font: inherit;
    color: inherit;
  }

  /* Bouton rond (lecture, muet…). */
  .line :global(.btn) {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-control);
    color: var(--text);
    cursor: pointer;
  }

  .line :global(.btn:hover) {
    background: var(--surface-hover);
  }

  @container (max-width: 120px) {
    .line :global(.wide) {
      display: none;
    }
  }
</style>
