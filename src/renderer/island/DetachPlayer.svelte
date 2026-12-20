<script lang="ts">
  // Poser le lecteur sur le bureau (widget épinglé) : bouton de la carte, ou glisser la ligne du
  // lecteur vers le bas. src/main/islandActions.ts choisit le widget, sans doublon.
  import MonitorArrowUpIcon from 'phosphor-svelte/lib/MonitorArrowUpIcon'

  const DRAG_PX = 36 // glisser vers le bas au-delà : détaché

  let start: number | null = null
  let swallow = false // le clic qui suit un glisser ouvrirait Photon

  function detach(event: MouseEvent): void {
    event.stopPropagation()
    window.island.detach()
  }

  function down(event: PointerEvent): void {
    swallow = false
    const target = event.target instanceof Element ? event.target : null
    start =
      event.button === 0 && target?.closest('.music') && !target.closest('button')
        ? event.clientY
        : null
  }

  function move(event: PointerEvent): void {
    if (start === null || event.clientY - start < DRAG_PX) return
    start = null
    swallow = true
    window.island.detach()
  }

  function click(event: MouseEvent): void {
    if (!swallow) return
    swallow = false
    event.stopPropagation()
  }
</script>

<svelte:document
  onpointerdown={down}
  onpointermove={move}
  onpointerup={() => (start = null)}
  onclickcapture={click}
/>

<button
  type="button"
  aria-label="Poser sur le bureau"
  title="Poser sur le bureau (ou glisser vers le bas)"
  onclick={detach}
  tabindex="-1"
>
  <MonitorArrowUpIcon size={16} weight="bold" />
</button>

<style>
  button {
    width: 32px;
    height: 32px;
    flex: none;
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: var(--radius-pill);
    background: var(--island-glass-sheen), var(--surface-control);
    box-shadow: var(--island-glass-bead);
    color: var(--text);
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  button:hover {
    background: var(--island-glass-sheen), var(--surface-hover);
  }

  button:active {
    transform: scale(var(--press-scale));
  }
</style>
