<script lang="ts">
  // Bouton Photon du dock (à la place du bouton Démarrer) : le logo en orbite, qui fait un tour au
  // survol ; clic, ouvre Photon. Sa matière dépend du look du dock (dock.css).
  import Logo from '../lib/Logo.svelte'
</script>

<button type="button" class="photon" aria-label="Ouvrir Photon" onclick={window.island.open}>
  <Logo size={30} />
</button>

<style>
  .photon {
    position: relative;
    flex: none;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    cursor: pointer;
    transition: transform var(--dur-spring) var(--ease-spring);
  }

  .photon:active {
    transform: scale(var(--press-scale));
  }
</style>
