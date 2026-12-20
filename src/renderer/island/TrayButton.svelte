<script lang="ts">
  // Flèche de la zone de notification (src/main/notifyArea.ts), quand Photon remplace la barre de
  // Windows : un clic ouvre les icônes des apps en arrière-plan (Wallpaper Engine, Lightshot…).
  // Clic, clic droit, double-clic : transmis à l'app, comme dans la barre de Windows. Le panneau
  // se ferme quand la souris s'en va, ou au clic droit (le menu de l'app prend le relais).
  // La classe `tb` dit à l'îlot de capter la souris ici sans ouvrir sa carte.
  import CaretUpIcon from 'phosphor-svelte/lib/CaretUpIcon'
  import type { TrayIcon } from '../../shared/taskbar'

  let { below = false }: { below?: boolean } = $props()

  const COLUMNS = 5
  const CELL = 40 // px d'une icône dans le panneau
  const GAP = 10 // px entre la barre et le panneau
  const CLOSE_DELAY = 300 // ms : le temps de passer de la flèche au panneau

  let icons = $state<TrayIcon[] | null>(null)
  window.island.onTray((next) => (icons = next))
  void window.island.tray().then((next) => (icons ??= next))

  let button = $state<HTMLElement>()
  let at = $state<{ left: number; top: number } | null>(null)
  let closeTimer: ReturnType<typeof setTimeout> | undefined

  const columns = $derived(Math.min(COLUMNS, Math.max(1, icons?.length ?? 1)))
  const width = $derived(columns * CELL + 16)
  const height = $derived(Math.ceil((icons?.length ?? 1) / COLUMNS) * CELL + 16)

  function toggle(): void {
    if (at || !button) return void (at = null)
    const r = button.getBoundingClientRect()
    at = {
      left: Math.min(Math.max(8, r.left + r.width / 2 - width / 2), innerWidth - width - 8),
      top: below ? r.bottom + GAP : r.top - GAP - height
    }
  }

  const keep = (): void => clearTimeout(closeTimer)
  function leave(): void {
    clearTimeout(closeTimer)
    if (at) closeTimer = setTimeout(() => (at = null), CLOSE_DELAY)
  }

  function send(id: string, which: 'left' | 'right' | 'double', event: MouseEvent): void {
    event.preventDefault()
    window.island.trayClick(id, which)
    if (which === 'right') at = null
  }

  const name = (tip: string): string => tip.split('\n')[0] || 'App'

  // Dans <body> : la barre (overflow) ne le rogne pas.
  function portal(node: HTMLElement): { destroy: () => void } {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (at = null)} />

{#if icons && icons.length > 0}
  <button
    type="button"
    class="arrow tb"
    class:open={at !== null}
    class:below
    bind:this={button}
    aria-label="Icônes cachées"
    aria-expanded={at !== null}
    title="Icônes cachées"
    onclick={toggle}
    onmouseenter={keep}
    onmouseleave={leave}
  >
    <CaretUpIcon size={14} weight="bold" />
  </button>
{/if}

{#if at && icons}
  <div
    class="panel tb"
    use:portal
    style:left="{at.left}px"
    style:top="{at.top}px"
    style:width="{width}px"
    style:--columns={columns}
    role="menu"
    tabindex="-1"
    onmouseenter={keep}
    onmouseleave={leave}
  >
    {#each icons as icon (icon.id)}
      <button
        type="button"
        class="icon"
        role="menuitem"
        title={icon.tip}
        aria-label={name(icon.tip)}
        onclick={(event) => send(icon.id, event.detail > 1 ? 'double' : 'left', event)}
        oncontextmenu={(event) => send(icon.id, 'right', event)}
      >
        {#if icon.icon}<img src={icon.icon} alt="" draggable="false" />{:else}<span class="letter"
            >{name(icon.tip)[0]}</span
          >{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .arrow {
    flex: none;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    align-self: center;
    padding: 0;
    pointer-events: auto;
    border: none;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--text-muted);
    cursor: pointer;
    transition:
      transform var(--dur-fast) var(--ease-out),
      opacity var(--dur-hover) var(--ease-out);
  }

  .arrow:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .below {
    transform: rotate(180deg);
  }

  .open {
    transform: rotate(180deg);
  }

  .below.open {
    transform: none;
  }

  .panel {
    position: fixed;
    z-index: 10;
    display: grid;
    grid-template-columns: repeat(var(--columns), 40px);
    grid-auto-rows: 40px;
    padding: 8px;
    box-sizing: border-box;
    pointer-events: auto;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-menu);
    background: var(--island-bg, var(--menu-bg-solid));
    box-shadow: var(--shadow-menu);
    animation: rise var(--dur-fast) var(--ease-out);
  }

  .icon {
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: var(--radius-icon);
    background: none;
    cursor: pointer;
  }

  .icon:hover {
    background: var(--surface-hover);
  }

  .icon:active {
    transform: scale(var(--press-scale));
  }

  img,
  .letter {
    width: 20px;
    height: 20px;
  }

  .letter {
    display: grid;
    place-items: center;
    border-radius: var(--radius-icon);
    background: var(--surface-control);
    color: var(--text);
    font-size: var(--text-11);
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
</style>
