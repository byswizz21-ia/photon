<script lang="ts">
  // Fichiers glissés depuis l'Explorateur sur l'îlot → Étagère. Pendant le survol, la pilule
  // s'élargit en zone de dépôt. La fenêtre de l'îlot laisse passer la souris : le survol (souris
  // transmise par Electron, onhover) la rend réceptive, et dès que le glisser quitte la zone, elle
  // redevient traversable pour que la fenêtre dessous reçoive le dépôt.
  import TrayArrowDownIcon from 'phosphor-svelte/lib/TrayArrowDownIcon'
  import { glass } from './glass'

  // zone : où un dépôt part sur l'Étagère ; barre (--- bar ---) : l'îlot seulement, le reste de la
  // bande capte quand même la souris (images déposées dessus : Bar.svelte).
  let {
    dragging = $bindable(false),
    onhover,
    zone = '.hit'
  }: { dragging?: boolean; onhover: (over: boolean) => void; zone?: string } = $props()

  // Pendant un survol, dragover revient au moins toutes les 350 ms (même souris immobile) :
  // plus rien pendant 1 s = glisser annulé (Échap) sans dragleave.
  const STALE_MS = 1000
  let stale: ReturnType<typeof setTimeout> | undefined
  // dragenter du nouvel élément arrive avant dragleave de l'ancien : à 0, le glisser a quitté
  // la page.
  let depth = 0

  function stop(): void {
    clearTimeout(stale)
    depth = 0
    if (!dragging) return
    dragging = false
    onhover(false)
  }

  const hasFiles = (event: DragEvent): boolean =>
    event.dataTransfer?.types.includes('Files') ?? false

  const onHit = (event: DragEvent, selector = zone): boolean =>
    event.target instanceof Element && event.target.closest(selector) !== null

  function over(event: DragEvent): void {
    if (!hasFiles(event)) return
    const hit = onHit(event)
    if (hit && event.dataTransfer) {
      event.preventDefault() // dépôt accepté ici
      event.dataTransfer.dropEffect = 'copy'
    }
    dragging = hit
    onhover(onHit(event, '.hit'))
    clearTimeout(stale)
    if (hit) stale = setTimeout(stop, STALE_MS)
  }

  function enter(event: DragEvent): void {
    depth++
    over(event)
  }

  function leave(): void {
    depth = Math.max(0, depth - 1)
    if (depth === 0) stop()
  }

  function drop(event: DragEvent): void {
    if (!dragging) return
    event.preventDefault()
    clearTimeout(stale)
    depth = 0
    dragging = false
    const paths = [...(event.dataTransfer?.files ?? [])]
      .map((file) => window.island.pathForFile(file))
      .filter(Boolean)
    if (paths.length) window.island.drop(paths)
  }
</script>

<svelte:document ondragenter={enter} ondragover={over} ondragleave={leave} ondrop={drop} />

<div
  class="drop glass-surface"
  use:glass
  class:hit={dragging}
  class:shown={dragging}
  aria-hidden={!dragging}
>
  <TrayArrowDownIcon size={18} weight="bold" aria-hidden="true" />
  <span>Déposer sur l'Étagère</span>
</div>

<style>
  .drop {
    position: absolute;
    top: 0;
    width: 300px;
    height: 56px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    border-style: dashed;
    border-color: var(--accent);
    border-radius: var(--radius-pill);
    color: var(--text);
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
    opacity: 0;
    transform: scale(0.4, 0.55);
    transform-origin: top center;
    pointer-events: none;
    transition:
      transform var(--dur-spring) var(--ease-spring),
      opacity var(--dur-fade) var(--ease-out);
  }

  .drop :global(svg) {
    color: var(--accent);
  }

  .shown {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }

  /* La pilule ne transparaît pas à travers le verre de la zone de dépôt. */
  :global(.stage:has(.shown) .pill) {
    opacity: 0;
  }

  :global(.notch) .drop {
    border-top: none;
    border-radius: 0 0 var(--radius-popover) var(--radius-popover);
  }

  :global(.still) .drop {
    transition: none;
  }
</style>
