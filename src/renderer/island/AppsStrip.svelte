<script lang="ts">
  // Apps de la barre de Photon : épinglées puis ouvertes, regroupées par app (src/main/taskbar.ts).
  // Point sous l'icône : app ouverte ; trait d'accent : au premier plan. Clic : lancer, passer à la
  // fenêtre, ou la réduire si elle est déjà devant ; clic milieu ou Maj+clic : nouvelle instance ;
  // clic droit : menu (épingler, nouvelle fenêtre, fermer). Plusieurs fenêtres : leur nombre en
  // pastille. Survol : nom de l'app et liste de ses fenêtres (clic sur une ligne = cette fenêtre).
  // La classe `tb` dit à l'îlot de capter la souris ici sans ouvrir sa carte.
  import type { TaskbarApp } from '../../shared/taskbar'

  let { apps, below = false }: { apps: TaskbarApp[]; below?: boolean } = $props()

  const CLOSE_DELAY = 200 // ms : le temps de passer de l'icône à la liste
  let hovered = $state<string | null>(null)
  let anchor = $state(0) // centre de l'icône survolée (px depuis la gauche de la bande)
  let closeTimer: ReturnType<typeof setTimeout> | undefined

  const shown = $derived(apps.find((a) => a.id === hovered) ?? null)

  function enter(app: TaskbarApp, event: MouseEvent): void {
    clearTimeout(closeTimer)
    const button = event.currentTarget as HTMLElement
    anchor = button.offsetLeft + button.offsetWidth / 2
    hovered = app.id
  }

  function leave(): void {
    clearTimeout(closeTimer)
    closeTimer = setTimeout(() => (hovered = null), CLOSE_DELAY)
  }

  function keep(): void {
    clearTimeout(closeTimer)
  }

  function click(app: TaskbarApp, event: MouseEvent): void {
    if (event.button === 0) window.island.taskbarClick(app.id, event.shiftKey)
    else if (event.button === 1) window.island.taskbarClick(app.id, true)
  }

  const initial = (name: string): string => [...name.trim()][0]?.toUpperCase() ?? '?'
</script>

<div class="strip tb glass-surface" role="toolbar" aria-label="Apps">
  {#each apps as app (app.id)}
    <button
      type="button"
      class="app"
      class:open={app.windows.length > 0}
      class:active={app.active}
      aria-label={app.name}
      onmouseenter={(event) => enter(app, event)}
      onmouseleave={leave}
      onmousedown={(event) => event.button === 1 && event.preventDefault()}
      onclick={(event) => click(app, event)}
      onauxclick={(event) => click(app, event)}
      oncontextmenu={(event) => {
        event.preventDefault()
        window.island.taskbarAppMenu(app.id)
      }}
    >
      {#if app.icon}
        <img src={app.icon} alt="" draggable="false" />
      {:else}
        <span class="letter" aria-hidden="true">{initial(app.name)}</span>
      {/if}
      <span class="mark" aria-hidden="true"></span>
      {#if app.windows.length > 1}
        <span class="count" aria-label="{app.windows.length} fenêtres">{app.windows.length}</span>
      {/if}
    </button>
  {/each}

  {#if shown}
    <div
      class="peek tb"
      class:below
      style:left="{anchor}px"
      role="menu"
      tabindex="-1"
      onmouseenter={keep}
      onmouseleave={leave}
    >
      <span class="name">{shown.name}</span>
      {#each shown.windows as w (w.hwnd)}
        <button
          type="button"
          class="row"
          role="menuitem"
          onclick={() => window.island.taskbarWindow(w.hwnd)}>{w.title}</button
        >
      {/each}
    </div>
  {/if}
</div>

<style>
  .strip {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    height: 44px;
    box-sizing: border-box;
    padding: 0 6px;
    pointer-events: auto;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-pill);
    background: var(--island-bg, var(--menu-bg-solid));
    box-shadow: var(--shadow-menu);
  }

  .app {
    position: relative;
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: var(--radius-icon);
    background: none;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  /* Survol : voile clair en fondu (opacity seulement). */
  .app::before {
    content: '';
    position: absolute;
    inset: 2px;
    border-radius: inherit;
    background: var(--surface-hover);
    opacity: 0;
    transition: opacity var(--dur-hover) var(--ease-out);
  }

  .app:hover::before,
  .app.active::before {
    opacity: 1;
  }

  .app:active {
    transform: scale(var(--press-scale));
  }

  img,
  .letter {
    position: relative;
    width: 28px;
    height: 28px;
  }

  .letter {
    display: grid;
    place-items: center;
    border-radius: var(--radius-icon);
    background: var(--surface-control);
    color: var(--text);
    font-size: var(--text-14);
    font-weight: var(--weight-semibold);
  }

  /* Repère sous l'icône : point (ouverte), trait d'accent (au premier plan). */
  .mark {
    position: absolute;
    bottom: 1px;
    left: 50%;
    width: 12px;
    height: 3px;
    margin-left: -6px;
    border-radius: var(--radius-pill);
    background: var(--text-muted);
    opacity: 0;
    transform: scaleX(0.33);
    transition:
      transform var(--dur-fast) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out);
  }

  .open .mark {
    opacity: 1;
  }

  .active .mark {
    background: var(--island-tint, var(--accent));
    transform: none;
  }

  /* Nombre de fenêtres ouvertes, en haut à droite de l'icône. */
  .count {
    position: absolute;
    top: 0;
    right: 0;
    min-width: 15px;
    height: 15px;
    box-sizing: border-box;
    padding: 0 4px;
    border-radius: var(--radius-pill);
    background: var(--island-tint, var(--accent));
    color: var(--on-accent);
    font-size: var(--text-11);
    font-weight: var(--weight-semibold);
    line-height: 15px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  /* Nom et fenêtres de l'app survolée, au-dessus de la bande (en dessous si elle est en haut). */
  .peek {
    position: absolute;
    bottom: calc(100% + 8px);
    min-width: 160px;
    max-width: 300px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px;
    pointer-events: auto;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-menu);
    background: var(--island-bg, var(--menu-bg-solid));
    box-shadow: var(--shadow-menu);
    color: var(--text);
    font-size: var(--text-12);
    transform: translateX(-50%);
  }

  .peek.below {
    top: calc(100% + 8px);
    bottom: auto;
  }

  .name {
    padding: 2px 8px 4px;
    color: var(--text-muted);
    font-weight: var(--weight-medium);
  }

  .row {
    padding: 6px 8px;
    overflow: hidden;
    border: none;
    border-radius: var(--radius-menu-item);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .row:hover {
    background: var(--surface-hover);
  }
</style>
