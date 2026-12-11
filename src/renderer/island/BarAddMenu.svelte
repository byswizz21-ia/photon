<script lang="ts">
  // Menu « Ajouter » de la barre : les widgets prévus pour une ligne (manifest.bar), par nom, comme
  // dans le menu de la grille. Pas de recherche : la fenêtre de la barre ne prend jamais le clavier.
  import { groupWidgets } from '../widgets/catalog'
  import { widgets } from '../widgets/registry'

  let { onpick }: { onpick: (type: string) => void } = $props()

  const entries = groupWidgets(
    Object.fromEntries(Object.entries(widgets).filter(([, manifest]) => manifest.bar))
  ).flatMap((group) => group.entries)
</script>

<div class="add-menu glass-surface hit" role="menu" aria-label="Ajouter à la barre">
  <p class="label">Ajouter à la barre</p>
  <ul>
    {#each entries as entry (entry.type)}
      <li>
        <button type="button" class="item" role="menuitem" onclick={() => onpick(entry.type)}>
          <entry.manifest.icon
            size={18}
            weight="duotone"
            color="var(--accent)"
            aria-hidden="true"
          />
          <span>{entry.manifest.name}</span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .add-menu {
    width: 320px;
    max-height: calc(var(--room) - 24px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-popover);
    background: var(--island-bg);
    box-shadow: var(--shadow-popover);
    color: var(--text);
    pointer-events: auto;
  }

  .label {
    margin: 2px 6px;
    font-size: var(--text-12);
    color: var(--text-muted);
  }

  ul {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: 0;
    border-radius: var(--radius-menu-item);
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--text-13);
    text-align: left;
    cursor: pointer;
  }

  .item:hover {
    background: var(--surface-hover);
  }
</style>
