<script lang="ts">
  // Une case par tuile : libellé, valeur, couleur choisie par le script. Mode édition : croix
  // pour en retirer une. Mises à jour poussées par Photon (aucune lecture répétée).
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { Tile } from '../../../shared/bridge'
  import { app } from '../../state.svelte'
  import { timeLabel } from '../../lib/when'
  import type { WidgetProps } from '../types'
  import type { TilesSettings } from './manifest'

  let { editing, preview }: WidgetProps<TilesSettings> = $props()

  let list = $state<Tile[]>([])
  void window.photon.tiles().then((t) => (list = t))
  $effect(() => window.photon.onTiles((t) => (list = t)))
</script>

<div class="w-body">
  <div class="w-head">
    <span class="w-label">Tuiles</span>
    {#if list.length}<span class="w-hint">{list.length}</span>{/if}
  </div>
  {#if !list.length}
    <p class="w-message">
      {app.settings.bridge.enabled
        ? 'Aucune tuile. Un script envoie POST /tile {id, label, value}.'
        : 'Active le point d’entrée local dans Réglages pour recevoir des tuiles.'}
    </p>
  {:else}
    <ul class="grid">
      {#each list as tile (tile.id)}
        <li
          style:--tile={tile.color ?? 'var(--accent)'}
          title="Mis à jour à {timeLabel(tile.updatedAt)}"
        >
          <span class="label">{tile.label}</span>
          <span class="value">{tile.value}</span>
          {#if editing && !preview}
            <button
              type="button"
              class="w-icon remove"
              aria-label="Retirer la tuile {tile.label}"
              onclick={() => window.photon.tileRemove(tile.id)}
            >
              <XIcon size={12} aria-hidden="true" />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .grid {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    grid-auto-rows: min-content;
    gap: 8px;
  }

  li {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 10px 12px;
    border-radius: var(--radius-row);
    background: var(--white-5);
    box-shadow: inset 3px 0 0 var(--tile);
  }

  .label {
    font-size: var(--text-12);
    color: var(--text-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .value {
    font-size: var(--text-18);
    font-weight: var(--weight-medium);
    font-variant-numeric: tabular-nums;
    color: var(--tile);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .remove {
    position: absolute;
    top: 4px;
    right: 4px;
  }
</style>
