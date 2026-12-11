<script lang="ts">
  // Bouton Démarrer de la barre de Photon : clic, menu Démarrer de Windows (même barre de Windows
  // cachée) ; clic droit, menu de Photon (ouvrir, réglages, rétablir la barre de Windows).
  // La classe `tb` dit à l'îlot de capter la souris ici sans ouvrir sa carte.
  import WindowsLogoIcon from 'phosphor-svelte/lib/WindowsLogoIcon'

  function menu(event: MouseEvent): void {
    event.preventDefault()
    window.island.taskbarMenu()
  }
</script>

<button
  type="button"
  class="start tb glass-surface"
  aria-label="Menu Démarrer"
  onclick={() => window.island.taskbarStart()}
  oncontextmenu={menu}
>
  <WindowsLogoIcon size={20} weight="fill" aria-hidden="true" />
</button>

<style>
  .start {
    position: relative;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    padding: 0;
    pointer-events: auto;
    border: 1px solid var(--glass-edge);
    border-radius: var(--radius-pill);
    background: var(--island-bg, var(--menu-bg-solid));
    box-shadow: var(--shadow-menu);
    color: var(--island-tint, var(--accent));
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  /* Survol : voile clair en fondu (opacity seulement). */
  .start::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--surface-hover);
    opacity: 0;
    transition: opacity var(--dur-hover) var(--ease-out);
  }

  .start:hover::after {
    opacity: 1;
  }

  .start:active {
    transform: scale(var(--press-scale));
  }
</style>
