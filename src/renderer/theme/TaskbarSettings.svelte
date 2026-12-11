<script lang="ts">
  // Réglages › « Barre des tâches » : la barre de Photon remplace celle de Windows
  // (src/main/taskbar.ts), apps épinglées (ajouter, retirer, importer celles de Windows).
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { Settings } from '../../shared/model'
  import { MAX_PINNED, RESCUE_SHORTCUT, isPinnable } from '../../shared/taskbar'
  import { app } from '../state.svelte'

  const taskbar = $derived(app.settings.island.taskbar)
  let icons = $state<Record<string, string>>({})
  const asked: Record<string, true> = {} // pas réactif : seulement pour ne pas redemander

  // Icônes des épinglées, lues une fois par chemin.
  $effect(() => {
    for (const path of taskbar.pinned) {
      if (asked[path]) continue
      asked[path] = true
      void window.photon.fileIcon(path).then((url) => (icons[path] = url ?? ''))
    }
  })

  async function save(
    patch: Partial<Settings['island']['taskbar']>,
    enable = false
  ): Promise<void> {
    const island = $state.snapshot(app.settings.island)
    const next = {
      ...island,
      enabled: island.enabled || enable, // la barre de Photon vit dans l'îlot
      taskbar: { ...island.taskbar, ...patch }
    }
    try {
      app.settings = await window.photon.saveSettings({ island: next } as Partial<Settings>)
    } catch (error) {
      console.error('[photon] réglage non enregistré', error)
    }
  }

  function addPinned(paths: string[]): void {
    const known = new Set(taskbar.pinned.map((p) => p.toLowerCase()))
    const added = paths.filter((p) => isPinnable(p) && !known.has(p.toLowerCase()))
    if (added.length) void save({ pinned: [...taskbar.pinned, ...added].slice(0, MAX_PINNED) })
  }

  const name = (path: string): string =>
    (path.split('\\').pop() ?? path).replace(/\.(exe|lnk)$/i, '')
</script>

<section>
  <h3>Barre des tâches</h3>
  <label class="check">
    <input
      type="checkbox"
      checked={taskbar.replace}
      onchange={(event) => save({ replace: event.currentTarget.checked }, true)}
    />
    <span>Remplacer la barre des tâches de Windows</span>
    <small>
      La barre de Windows se cache et celle de Photon prend sa place. En cas de souci,
      {RESCUE_SHORTCUT} la fait revenir tout de suite ; elle revient aussi quand Photon quitte.
    </small>
  </label>
  <div class="field">
    <span class="line">Apps épinglées</span>
    {#each taskbar.pinned as path (path)}
      <div class="row">
        {#if icons[path]}<img src={icons[path]} alt="" />{:else}<span class="blank"></span>{/if}
        <span class="file" title={path}>{name(path)}</span>
        <button
          type="button"
          class="action icon"
          aria-label="Retirer {name(path)}"
          title="Retirer"
          onclick={() => save({ pinned: taskbar.pinned.filter((p) => p !== path) })}
        >
          <XIcon size={14} weight="bold" aria-hidden="true" />
        </button>
      </div>
    {/each}
    <div class="row buttons">
      <button
        type="button"
        class="action"
        onclick={async () => addPinned(await window.photon.pickApps())}
      >
        Ajouter une app…
      </button>
      <button
        type="button"
        class="action"
        onclick={async () => addPinned(await window.photon.windowsPinned())}
      >
        Importer celles de Windows
      </button>
    </div>
    <small>Dans la barre, avant les apps ouvertes. Clic milieu : nouvelle fenêtre.</small>
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  h3 {
    margin: 0;
    font-size: var(--text-12);
    font-weight: var(--weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--text-faint);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: var(--text-13);
  }

  .line {
    font-size: var(--text-13);
  }

  small {
    color: var(--text-faint);
    font-size: var(--text-12);
  }

  .check {
    display: grid;
    grid-template-columns: 18px 1fr;
    align-items: center;
    gap: 2px 10px;
    font-size: var(--text-13);
    cursor: pointer;
  }

  .check input {
    margin: 0;
    accent-color: var(--accent);
    cursor: inherit;
  }

  .check small {
    grid-column: 2;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .buttons {
    flex-wrap: wrap;
    gap: 8px;
  }

  .buttons .action {
    white-space: nowrap;
  }

  img,
  .blank {
    width: 20px;
    height: 20px;
    flex: none;
  }

  .file {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
  }
</style>
