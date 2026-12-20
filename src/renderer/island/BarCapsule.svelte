<script lang="ts">
  // Capsule d'un widget dans la barre : sa version compacte (manifest.bar.component) ou, à défaut,
  // son composant normal. Un widget qui plante n'affiche une erreur que dans sa capsule. En
  // édition : le contenu ne capte plus la souris (on le saisit pour le ranger), poignée de
  // largeur à gauche (dock : double-clic = largeur du contenu) et bouton pour le retirer.
  import { glass } from './glass'
  import WarningCircleIcon from 'phosphor-svelte/lib/WarningCircleIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import type { WidgetInstance } from '../../shared/model'
  import { mergeSettings } from '../grid/layout'
  import type { WidgetManifest, WidgetSettings } from '../widgets/types'

  let {
    widget,
    manifest,
    width,
    editing,
    fit = false,
    dragged,
    shift,
    onsave,
    ongrab,
    onresize,
    onfit,
    onremove
  }: {
    widget: WidgetInstance
    manifest: WidgetManifest
    width: number | undefined // px ; dock sans largeur choisie : celle du contenu
    editing: boolean
    fit?: boolean // dock : à même son verre
    dragged: boolean
    shift: number // px : décalage de la capsule saisie (transform)
    onsave: (settings: WidgetSettings) => void
    ongrab: (event: PointerEvent) => void
    onresize: (event: PointerEvent) => void
    onfit: () => void
    onremove: () => void
  } = $props()

  const settings = $derived(mergeSettings(manifest.defaults, widget.settings))
  const Widget = $derived(manifest.bar?.component ?? manifest.component)

  function save(next: WidgetSettings): void {
    widget.settings = { ...widget.settings, ...next }
    onsave(widget.settings)
  }

  const crash = (): never => {
    throw new Error('Plantage de test (menu Debug)')
  }

  function logError(error: unknown): void {
    console.error(`[photon] le widget « ${widget.type} » de la barre a planté`, error)
  }
</script>

<div
  class="cap"
  class:glass-surface={!fit}
  use:glass
  class:editing
  class:dragged
  data-id={widget.id}
  class:fit
  style:width={width === undefined ? undefined : `${width}px`}
  style:transform={shift ? `translateX(${shift}px)` : undefined}
  aria-label={manifest.name}
  role="group"
  onpointerdown={(event) => editing && ongrab(event)}
>
  <div class="content">
    <svelte:boundary onerror={logError}>
      <!-- Menu Debug › Barre : widget qui plante (l'erreur doit rester dans sa capsule). -->
      {#if widget.settings['debugCrash'] === true}{crash()}{/if}
      <Widget {settings} editing={false} {save} preview={false} />
      {#snippet failed(error, reset)}
        <button type="button" class="failed" title={String(error)} onclick={reset}>
          <WarningCircleIcon size={16} weight="fill" aria-hidden="true" />
          <span>Erreur · réessayer</span>
        </button>
      {/snippet}
    </svelte:boundary>
  </div>
  {#if editing}
    <span
      class="grip"
      role="separator"
      aria-label="Largeur de {manifest.name}"
      title={fit ? 'Largeur · double-clic : celle du contenu' : 'Largeur'}
      onpointerdown={(event) => {
        event.stopPropagation()
        onresize(event)
      }}
      ondblclick={fit ? onfit : undefined}
    ></span>
  {/if}
  {#if editing}
    <button
      type="button"
      class="remove"
      aria-label="Retirer {manifest.name} de la barre"
      title="Retirer"
      onpointerdown={(event) => event.stopPropagation()}
      onclick={onremove}
    >
      <XIcon size={12} weight="bold" aria-hidden="true" />
    </button>
  {/if}
</div>

<style>
  /* Matière : .glass-surface (glass.css) : ni bordure, ni fond, ni ombre ici. */
  .cap {
    position: relative;
    flex: 0 1 auto; /* barre trop pleine : les capsules se serrent au lieu d'être coupées */
    min-width: 40px;
    height: var(--cap-h);
    box-sizing: border-box;
    border-radius: var(--radius-pill);
    color: var(--text);
    transition:
      transform var(--dur-spring) var(--ease-spring),
      opacity var(--dur-fade) var(--ease-out);
  }

  .content {
    height: 100%;
    container-type: size;
    overflow: hidden;
    border-radius: inherit;
  }

  /* --- dock --- Sans verre propre : le widget vit dans le verre du dock, à la largeur de son
     contenu (un conteneur de taille l'écraserait à 0). */
  .fit .content {
    container-type: normal;
  }

  .editing {
    cursor: grab;
  }

  .editing .content {
    pointer-events: none;
  }

  .dragged {
    z-index: 2;
    cursor: grabbing;
    opacity: 0.9;
    transition: opacity var(--dur-fade) var(--ease-out); /* suit la souris sans retard */
  }

  /* Poignée de largeur : bord gauche (la barre s'aligne à droite, la capsule grandit vers la gauche). */
  .grip {
    position: absolute;
    left: -3px;
    top: 20%;
    bottom: 20%;
    width: 6px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    cursor: ew-resize;
  }

  .remove {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--surface-chip);
    color: var(--text);
    cursor: pointer;
  }

  .remove:hover {
    background: var(--surface-chip-danger);
    color: var(--danger-text);
  }

  .failed {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 10px;
    border: 0;
    background: none;
    color: var(--danger-text);
    font: inherit;
    font-size: var(--text-12);
    white-space: nowrap;
    cursor: pointer;
  }
</style>
