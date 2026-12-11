<script lang="ts">
  // Activité dans la carte ouverte (survol) : titre, détail et, s'il y en a une, sa barre
  // (volume réglé à la molette pendant que la carte est ouverte).
  import type { IslandShown } from '../../shared/island'

  let { activity }: { activity: IslandShown } = $props()
</script>

<div class="row">
  <span class="title">{activity.title}</span>
  {#if activity.body}<span class="muted">{activity.body}</span>{/if}
  {#if activity.progress !== null}
    <span class="track" aria-hidden="true">
      <span class="fill" style:transform="scaleX({activity.progress})"></span>
    </span>
  {/if}
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: var(--text-13);
  }

  .title,
  .muted {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-weight: var(--weight-medium);
  }

  .muted {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .track {
    flex: 1;
    min-width: 60px;
    height: 4px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-control);
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left center;
    transition: transform var(--dur-fast) var(--ease-out);
  }
</style>
