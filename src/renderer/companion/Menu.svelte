<script lang="ts" module>
  export type MenuAction =
    'talk' | 'new' | 'photon' | 'mic' | 'tag' | 'flip' | 'sleep' | 'hide' | 'settings'
</script>

<script lang="ts">
  // Menu du clic droit sur le compagnon : verre des menus de Photon, ouvert sous la souris et
  // gardé dans l'écran. Échap est géré par le calque (Companion.svelte), avec la bulle.
  import ArrowSquareOutIcon from 'phosphor-svelte/lib/ArrowSquareOutIcon'
  import ArrowsClockwiseIcon from 'phosphor-svelte/lib/ArrowsClockwiseIcon'
  import ChatCircleIcon from 'phosphor-svelte/lib/ChatCircleIcon'
  import EyeSlashIcon from 'phosphor-svelte/lib/EyeSlashIcon'
  import GearSixIcon from 'phosphor-svelte/lib/GearSixIcon'
  import MicrophoneIcon from 'phosphor-svelte/lib/MicrophoneIcon'
  import MicrophoneSlashIcon from 'phosphor-svelte/lib/MicrophoneSlashIcon'
  import MoonIcon from 'phosphor-svelte/lib/MoonIcon'
  import PersonSimpleRunIcon from 'phosphor-svelte/lib/PersonSimpleRunIcon'
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon'

  let {
    x,
    y,
    photon = false,
    mic = false,
    games = true,
    onpick
  }: {
    x: number
    y: number
    photon?: boolean // la conversation a des messages : « Ouvrir dans Photon »
    mic?: boolean // mode écoute actif : « Arrêter l'écoute »
    games?: boolean // jeux et salto : jamais en mouvement réduit
    onpick: (action: MenuAction) => void
  } = $props()

  const MARGIN = 8
  let width = $state(0)
  let height = $state(0)

  // À droite et sous la souris, sinon à gauche ou au-dessus pour rester dans l'écran.
  const left = $derived(x + width + MARGIN > innerWidth ? Math.max(MARGIN, x - width) : x)
  const top = $derived(y + height + MARGIN > innerHeight ? Math.max(MARGIN, y - height) : y)
</script>

<ul
  class="menu companion-menu"
  role="menu"
  aria-label="Compagnon"
  style:left="{left}px"
  style:transform-origin="{left < x ? 'right' : 'left'}
  {top < y ? 'bottom' : 'top'}"
  style:top="{top}px"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('talk')}>
      <ChatCircleIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
      Parler
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('new')}>
      <PlusIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
      Nouvelle conversation
    </button>
  </li>
  {#if photon}
    <li role="none">
      <button type="button" role="menuitem" onclick={() => onpick('photon')}>
        <ArrowSquareOutIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
        Ouvrir dans Photon
      </button>
    </li>
  {/if}
  <li role="separator" class="separator"></li>
  {#if games}
    <li role="none">
      <button type="button" role="menuitem" onclick={() => onpick('tag')}>
        <PersonSimpleRunIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
        Jouer à chat
      </button>
    </li>
    <li role="none">
      <button type="button" role="menuitem" onclick={() => onpick('flip')}>
        <ArrowsClockwiseIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
        Faire un salto
      </button>
    </li>
  {/if}
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('mic')}>
      {#if mic}
        <MicrophoneSlashIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
        Arrêter l'écoute
      {:else}
        <MicrophoneIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
        Mode écoute
      {/if}
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('sleep')}>
      <MoonIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
      Dormir
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('hide')}>
      <EyeSlashIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
      Se cacher 1&nbsp;h
    </button>
  </li>
  <li role="none">
    <button type="button" role="menuitem" onclick={() => onpick('settings')}>
      <GearSixIcon size={20} weight="duotone" color="var(--accent)" aria-hidden="true" />
      Réglages
    </button>
  </li>
</ul>

<style>
  .companion-menu {
    position: fixed;
    right: auto;
    min-width: 180px;
    /* Calque transparent : Chromium n'y floute pas le fond, le menu doit être presque opaque. */
    background: var(--glass-sheen), var(--menu-bg-solid);
    animation: open var(--dur-reveal) var(--ease-out);
  }

  .companion-menu button {
    border-radius: var(--radius-menu-item);
    font-size: var(--text-14);
    white-space: nowrap;
  }

  .separator {
    height: 1px;
    margin: 4px 6px;
    background: var(--line);
  }

  @keyframes open {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }
</style>
