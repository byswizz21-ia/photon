<script lang="ts">
  // Molette au-dessus de la pilule ou de la carte : volume (src/main/islandActions.ts). Les
  // petits deltas du pavé tactile s'additionnent jusqu'à faire un cran.
  import { wheelSteps } from '../../shared/islandActions'

  let rest = 0

  function onWheel(event: WheelEvent): void {
    // Pas sur les widgets de la barre (--- bar ---) : seulement l'îlot et sa carte.
    if (!(event.target instanceof Element) || !event.target.closest('.pill, .dot, .card.hit'))
      return
    const { steps, rest: left } = wheelSteps(rest, event.deltaY, event.deltaMode)
    rest = left
    if (steps) window.island.wheel(steps)
  }
</script>

<svelte:document onwheel={onWheel} />
