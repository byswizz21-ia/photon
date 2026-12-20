<script lang="ts">
  // Tiroir web : cadre de verre à droite de Photon (barre d'outils), la page elle-même est une
  // vue native posée par Windows dans la zone .page (src/main/webdrawer.ts). Fermé par la
  // croix, Échap, un clic à côté, ou quand Photon se cache.
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon'
  import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon'
  import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { DrawerBounds, DrawerState } from '../../../shared/api'
  import { siteLabel } from '../../../shared/sites'
  import { app } from '../../state.svelte'

  let { url, mobile, onclose }: { url: string; mobile: boolean; onclose: () => void } = $props()

  const OPEN_FALLBACK_MS = 400 // animationend manqué (onglet caché…) : on ouvre quand même

  let page = $state<HTMLElement>()
  let view = $state<DrawerState | null>(null)
  let started = false

  // Le tiroir vit dans <body> : aucune carte (flou, overflow) ne le rogne.
  function portal(node: HTMLElement): { destroy: () => void } {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }

  function bounds(): DrawerBounds | null {
    if (!page) return null
    const r = page.getBoundingClientRect()
    const radius = parseFloat(getComputedStyle(page).borderTopLeftRadius) || 0
    return { x: r.left, y: r.top, width: r.width, height: r.height, radius }
  }

  // Une fois le cadre en place (fin de l'animation) : la vue native n'est pas animable.
  function start(): void {
    const b = bounds()
    if (started || !b) return
    started = true
    window.photon.drawerOpen(url, mobile, b)
  }

  $effect(() => {
    const timer = setTimeout(start, OPEN_FALLBACK_MS)
    const off = window.photon.onDrawer((state) => {
      if (started && !state.open)
        onclose() // fermé côté Windows (Photon caché)
      else view = state
    })
    const follow = (): void => {
      const b = started && bounds()
      if (b) window.photon.drawerBounds(b)
    }
    const observer = new ResizeObserver(follow)
    if (page) observer.observe(page)
    window.addEventListener('resize', follow)
    return () => {
      clearTimeout(timer)
      off()
      observer.disconnect()
      window.removeEventListener('resize', follow)
      if (started) window.photon.drawerCommand('close')
    }
  })

  // Photon caché ou passé en barre seule : le tiroir se ferme.
  $effect(() => {
    if (!app.visible || app.mini) onclose()
  })

  function key(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onclose()
  }
</script>

<svelte:window onkeydowncapture={key} />

<div class="layer" use:portal>
  <button type="button" class="scrim" aria-label="Fermer le site" onclick={onclose}></button>
  <section
    class="drawer"
    class:mobile
    aria-label={siteLabel(url)}
    onanimationend={(event) => event.target === event.currentTarget && start()}
  >
    <header>
      <button
        type="button"
        class="w-icon"
        aria-label="Retour"
        disabled={!view?.back}
        onclick={() => window.photon.drawerCommand('back')}
      >
        <ArrowLeftIcon size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        class="w-icon"
        class:spin={view?.loading}
        aria-label="Recharger"
        onclick={() => window.photon.drawerCommand('reload')}
      >
        <ArrowClockwiseIcon size={15} aria-hidden="true" />
      </button>
      <span class="title" title={view?.url || url}>
        {view?.title || siteLabel(view?.url || url)}
      </span>
      <button
        type="button"
        class="w-icon"
        aria-label="Ouvrir dans le navigateur"
        title="Ouvrir dans le navigateur"
        onclick={() => window.photon.drawerCommand('external')}
      >
        <ArrowSquareOutIcon size={15} aria-hidden="true" />
      </button>
      <button type="button" class="w-icon" aria-label="Fermer" onclick={onclose}>
        <XIcon size={15} aria-hidden="true" />
      </button>
    </header>
    <div class="page" bind:this={page}></div>
  </section>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 200; /* au-dessus de la grille, des poignées et du menu Ajouter */
    -webkit-app-region: no-drag;
  }

  .scrim {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: var(--black-30);
    cursor: default;
  }

  .drawer {
    position: absolute;
    top: 12px;
    right: 12px;
    bottom: 12px;
    box-sizing: border-box;
    width: min(1000px, calc(100% - 96px));
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-panel);
    background: var(--glass-sheen), var(--drawer-bg-solid);
    backdrop-filter: var(--glass-filter-drawer);
    box-shadow: var(--shadow-popover);
    animation: open var(--dur-reveal) var(--ease-out);
  }

  .drawer.mobile {
    width: min(420px, calc(100% - 24px));
  }

  @keyframes open {
    from {
      opacity: 0;
      transform: translateX(16px);
    }
  }

  header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .title {
    flex: 1;
    min-width: 0;
    padding: 0 6px;
    font-size: var(--text-13);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .spin :global(svg) {
    animation: turn var(--dur-logo-turn) linear infinite;
  }

  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }

  /* Place de la page : la vue native s'y pose, avec les mêmes coins arrondis. */
  .page {
    flex: 1;
    min-height: 0;
    border-radius: var(--radius);
    background: var(--white-4);
  }
</style>
