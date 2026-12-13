<script lang="ts" module>
  export type MenuAction = 'sleep' | 'hide' | 'settings'
</script>

<script lang="ts">
  // Menu du clic droit sur le compagnon : verre des menus de Photon, ouvert sous la souris et
  // gardé dans l'écran. « Parler » et « Nouvelle conversation » arrivent au V1.
  import EyeSlashIcon from 'phosphor-svelte/lib/EyeSlashIcon'
  import GearSixIcon from 'phosphor-svelte/lib/GearSixIcon'
  import MoonIcon from 'phosphor-svelte/lib/MoonIcon'

  let {
    x,
    y,
    onpick,
    onclose
  }: { x: number; y: number; onpick: (action: MenuAction) => void; onclose: () => void } = $props()

  const MARGIN = 8
  let width = $state(0)
  let height = $state(0)

  // À droite et sous la souris, sinon à gauche ou au-dessus pour rester dans l'écran.
  const left = $derived(x + width + MARGIN > innerWidth ? Math.max(MARGIN, x - width) : x)
  const top = $derived(y + height + MARGIN > innerHeight ? Math.max(MARGIN, y - height) : y)

  // Le calque ne prend jamais le clavier (fenêtre inactivable) : Échap sert si cela change.
  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') onclose()
  }
</script>

<svelte:window onkeydown={onKeydown} />

<ul
  class="menu companion-menu"
  role="menu"
  style:left="{left}px"
  style:top="{top}px"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('sleep')}>
      <MoonIcon size={16} aria-hidden="true" />
      Dormir
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('hide')}>
      <EyeSlashIcon size={16} aria-hidden="true" />
      Se cacher 1 h
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('settings')}>
      <GearSixIcon size={16} aria-hidden="true" />
      Réglages
    </button>
  </li>
</ul>

<style>
  .companion-menu {
    position: fixed;
    right: auto;
    min-width: 180px;
    transform-origin: top left;
    animation: open var(--dur-reveal) var(--ease-out);
  }

  .companion-menu button {
    border-radius: var(--radius-menu-item);
    font-size: var(--text-14);
  }

  @keyframes open {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }
</style>
